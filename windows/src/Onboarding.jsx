import { isMineruReady } from '../electron/mineru-readiness.mjs';
import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, BookOpen, Check, ChevronRight, Download, FileText, HardDrive, Languages, LockKeyhole, RefreshCw, Settings2, Sparkles, Square } from 'lucide-react';
import { TRANSLATION_MODELS, ASSISTANT_MODELS, MODEL_CATALOG_VERIFIED_AT, modelSettingsPatch, isCatalogModelSelected } from './modelCatalog.mjs';
import { hasOllamaModel, usesWindowsOllamaEndpoint } from '../electron/ollama-models.mjs';
import { ModelCard, ModelMemoryGuide } from './ModelRecommendations.jsx';
import { guideStatuses, parserGuide } from './onboardingStatus.mjs';
import './onboarding.css';

const api = window.paperBridge;
const emptyModels = [];
const steps = [
  { title: 'Start reading', icon: BookOpen }, { title: 'Ollama', icon: HardDrive },
  { title: 'Translation model', icon: Languages }, { title: 'MinerU parser', icon: FileText },
  { title: 'Explanation model', icon: Sparkles }, { title: 'Setup summary', icon: Check }
];
const terminal = phase => ['done', 'error', 'cancelled'].includes(phase);
const progressBytes = value => `${(Number(value || 0) / 1024 ** 2).toFixed(0)} MB`;
const setupIdentity = (baseURL, mineruExecutable, backend) => JSON.stringify([baseURL || '', mineruExecutable || '', backend || 'auto']);

function Heading({ eyebrow, title, children }) {
  return <header className="onboarding-heading"><small>{eyebrow}</small><h2 id="onboarding-page-title">{title}</h2><p>{children}</p></header>;
}

function Callout({ title, children }) {
  return <div className="onboarding-callout"><strong>{title}</strong><p>{children}</p></div>;
}

function ReadinessRow({ title, detail, ready, optional }) {
  return <div className={`onboarding-readiness ${ready ? 'ready' : ''}`}><span aria-hidden="true">{ready ? <Check size={18} /> : optional ? '—' : '!'}</span><div><strong>{title} {optional && <small>Optional</small>}</strong><p>{detail}</p></div></div>;
}

export default function Onboarding({ settings, onSettings, onFinish, onOpenSetup, progress, pullProgress, hasPaper, paperBusy, pulling, models = emptyModels, onInstall, onDownload, onBackgroundStatus, onBusyChange }) {
  const identity = setupIdentity(settings.ollamaBaseURL, settings.mineruExecutable, settings.mineruBackend);
  const [diagnosisState, setDiagnosis] = useState(null);
  const [modelState, setKnownModels] = useState({ identity, values: models });
  const diagnosis = diagnosisState?.identity === identity ? diagnosisState.value : null;
  const knownModels = modelState.identity === identity ? modelState.values : emptyModels;
  const [checking, setChecking] = useState(true);
  const [failed, setFailed] = useState(null);
  const [operation, setOperation] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const settingsRef = useRef(settings);
  const mounted = useRef(true);
  const ownOperation = useRef(false);
  const refreshVersion = useRef(0);
  const previousPhases = useRef({ setup: progress?.phase, model: pullProgress?.phase });
  const scrollHost = useRef(null);
  settingsRef.current = settings;
  const page = Math.max(0, Math.min(5, Number.isInteger(settings.onboardingPage) ? settings.onboardingPage : 0));
  const externalPull = pulling || pullProgress?.phase === 'pulling';
  const busy = Boolean(operation || diagnosis?.busy || externalPull);
  const ollamaReady = diagnosis?.ollama?.running === true;
  const mineruReady = isMineruReady(diagnosis?.mineru);
  const parserIssue = diagnosis?.mineru?.runtime?.reason;
  const modelProgress = operation?.kind !== 'model' || pullProgress?.model === operation.id ? pullProgress : null;
  const setupProgress = progress || (diagnosis?.busy ? diagnosis.progress : null);
  const candidateProgress = operation?.kind === 'model' || externalPull ? modelProgress : setupProgress;
  const currentProgress = terminal(candidateProgress?.phase) ? null : candidateProgress;
  const active = operation || (externalPull ? { kind: 'model', id: pullProgress?.model } : diagnosis?.busy ? { kind: setupProgress?.phase, id: setupProgress?.model } : null);
  const stepsState = guideStatuses({ diagnosis, settings, models: knownModels, checking, active, failed });
  const provider = settings.aiProvider === 'openai' ? 'OpenAI' : 'Ollama';

  function config(overrides = {}) {
    const current = settingsRef.current;
    return { baseURL: current.ollamaBaseURL, mineruExecutable: current.mineruExecutable, mineruBackend: current.mineruBackend,
      models: [...new Set([current.translationModel, current.summaryModel, current.explainModel, current.quickLookupModel].filter(Boolean))], ...overrides };
  }

  async function refresh(overrides) {
    const version = ++refreshVersion.current;
    const request = config(overrides);
    const requestIdentity = setupIdentity(request.baseURL, request.mineruExecutable, request.mineruBackend);
    const isCurrent = () => mounted.current && version === refreshVersion.current
      && requestIdentity === setupIdentity(settingsRef.current.ollamaBaseURL, settingsRef.current.mineruExecutable, settingsRef.current.mineruBackend);
    if (mounted.current) setChecking(true);
    try {
      const result = await api.setupStatus(request);
      if (isCurrent()) {
        setDiagnosis({ identity: requestIdentity, value: result });
        setKnownModels({ identity: requestIdentity, values: result.ollama?.models || [] });
      }
      return result;
    } catch (cause) {
      if (isCurrent()) setError(cause.message);
      return null;
    } finally { if (isCurrent()) setChecking(false); }
  }

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; refreshVersion.current++; }; }, []);
  useEffect(() => {
    setDiagnosis(null); setError(''); refresh();
    return () => { refreshVersion.current++; };
  }, [identity]);
  useEffect(() => { setKnownModels({ identity, values: models }); }, [models]);
  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);
  useEffect(() => {
    const changed = previousPhases.current.setup !== progress?.phase && terminal(progress?.phase)
      || previousPhases.current.model !== pullProgress?.phase && terminal(pullProgress?.phase);
    previousPhases.current = { setup: progress?.phase, model: pullProgress?.phase };
    if (!ownOperation.current && changed) {
      setCancelling(false); refresh();
    }
  }, [progress?.phase, pullProgress?.phase]);
  useEffect(() => { if (scrollHost.current) scrollHost.current.scrollTop = 0; }, [page]);

  function changePage(value) {
    if (page === value) return;
    if (!busy) { setError(''); setMessage(''); }
    onSettings({ onboardingPage: Math.max(0, Math.min(5, value)) });
  }

  async function installComponent(kind, repairMineru = false) {
    if (busy || ownOperation.current) return;
    setFailed(null); ownOperation.current = true; setOperation({ kind }); onBusyChange?.(true); setError(''); setMessage(''); setCancelling(false);
    try {
      const result = await onInstall(config({ components: { ollama: kind === 'ollama', models: false, mineru: kind === 'mineru' }, repairMineru }));
      const detail = result.warning || `${kind === 'ollama' ? 'Ollama' : 'MinerU'} setup completed.`;
      if (mounted.current) {
        setMessage(detail);
        await refresh();
      } else onBackgroundStatus(detail);
    } catch (cause) {
      if (mounted.current) {
        if (!/cancel|abort/i.test(cause.message)) setFailed(kind);
        setError(cause.message);
        await refresh();
      } else onBackgroundStatus(cause.message);
    } finally {
      ownOperation.current = false;
      if (mounted.current) { setOperation(null); setCancelling(false); }
    }
  }

  function useModel(model, available = knownModels) {
    onSettings(modelSettingsPatch(settingsRef.current, model, available));
    setMessage(model.role === 'translation' ? `${model.title} is selected for translation. Following assistant roles use it too.` : `${model.title} is selected for Summary, Explain, and quick lookup.`);
  }

  async function downloadOrUse(model) {
    if (busy || checking || paperBusy || !ollamaReady || ownOperation.current) return;
    setError(''); setMessage(''); setFailed(null);
    if (hasOllamaModel(knownModels, model.id)) { useModel(model); return; }
    ownOperation.current = true; setOperation({ kind: 'model', id: model.id }); onBusyChange?.(true); setCancelling(false);
    try {
      const result = await onDownload(model);
      if (mounted.current) {
        if (result.error) {
          if (!/cancel|abort/i.test(result.error)) setFailed(model.id);
          setError(result.error);
        }
        else setMessage(result.message);
      }
    } catch (cause) { if (mounted.current) { setFailed(model.id); setError(cause.message); } }
    finally { ownOperation.current = false; if (mounted.current) { setOperation(null); setCancelling(false); } }
  }

  async function cancel() {
    if (cancelling) return;
    setCancelling(true);
    try {
      if (operation?.kind === 'model' || externalPull) await api.cancelPullModel();
      else await api.setupCancel();
    } catch (cause) { setError(cause.message); setCancelling(false); }
  }

  const storage = usesWindowsOllamaEndpoint(settings.ollamaBaseURL) ? diagnosis?.hardware?.modelStorage : null;
  const renderModels = items => <>
    {!ollamaReady ? <button className="button outline" onClick={() => changePage(1)}>Go to Ollama to enable model downloads</button>
      : paperBusy ? <p>Finish the current paper task before switching models.</p>
      : provider === 'OpenAI' && <p>OpenAI is selected. To use a local model, choose Ollama in Settings → Models.</p>}
    <div className="onboarding-models">{items.map(model => <ModelCard key={model.id} model={model} storage={storage}
    installed={hasOllamaModel(knownModels, model.id)} selected={isCatalogModelSelected(settings, model, knownModels)}
    active={operation?.id === model.id || (externalPull && pullProgress?.model === model.id)}
    disabled={busy || checking || paperBusy || !ollamaReady} onAction={() => downloadOrUse(model)} />)}</div></>;

  return <section className="onboarding" aria-labelledby="onboarding-page-title" data-onboarding-page={page}>
    <aside className="onboarding-rail"><div className="onboarding-brand"><img src="./brand.png" alt="" /><div><strong>PaperBridge</strong><span>Getting started</span></div></div>
      <ol aria-label="Setup steps">{steps.map(({ title, icon: Icon }, index) => {
        const state = stepsState[index];
        return <li key={title}>
          <button type="button" aria-current={index === page ? 'step' : undefined} aria-label={title}
            aria-description={state?.label} data-state={state?.state} onClick={() => changePage(index)}>
            <Icon aria-hidden="true" size={17} />
            <span><b>{title}</b>{state && <small>{state.label}</small>}</span>
            {state?.state === 'ready' && <Check aria-hidden="true" size={14} />}
          </button>
        </li>;
      })}</ol>
      <p className="onboarding-private"><LockKeyhole size={15} /> Local AI on this PC</p>
    </aside>
    <div className="onboarding-main"><div className="onboarding-content" ref={scrollHost}>
      <div className="onboarding-topline">
        <span>Step {page + 1} of {steps.length}</span>
        <select className="guide-step-select" aria-label="Setup step" value={page} onChange={event => changePage(Number(event.target.value))}>
          {steps.map(({ title }, index) => <option key={title} value={index}>{title}{stepsState[index] ? ' · ' + stepsState[index].label : ''}</option>)}
        </select>
        <button className="button ghost" disabled={checking || busy} title="Check Ollama, local models and MinerU again" onClick={() => { setFailed(null); setError(''); refresh(); }}><RefreshCw size={14} />{checking ? 'Checking…' : 'Refresh status'}</button></div>
      {page === 0 && <><Heading eyebrow="READ WITHOUT SETUP" title="Build your local reading setup.">Open a PDF to search, highlight and take notes. Add translation and explanations whenever you need them.</Heading>
        <article className="onboarding-example">
          <strong>Practice paper · Original</strong>
          <p>Readers need to connect a claim to the method and evidence that support it.</p>
          <strong>Example translation</strong>
          <p lang="zh-Hans">读者需要把论文中的论点与支撑它的研究方法和证据联系起来。</p>
        </article>
        {!hasPaper && <button className="button outline" title="Open a fictional paper without sending a model request" disabled={paperBusy} onClick={() => onFinish('practice')}><BookOpen size={16} /> Try a Practice Paper</button>}
        <p className="onboarding-privacy">Ollama runs locally. For online translation, choose OpenAI in Settings → Models. Sending text requires permission each session and may incur API charges.</p>
      </>}
      {page === 1 && <><Heading eyebrow="REQUIRED FOR LOCAL AI" title="Start with Ollama.">Install the official signed Windows runtime or start the copy already on this PC.</Heading>
        <div className="onboarding-tool-card"><ReadinessRow title={ollamaReady ? 'Ollama is ready' : diagnosis?.ollama?.installed ? 'Ollama is installed' : 'Ollama runtime'} ready={ollamaReady} detail={ollamaReady ? 'Connected to the local API.' : diagnosis?.ollama?.installed ? 'Start the existing installation to use local AI.' : 'The official Windows installer will be downloaded when you click Install.'} />
          {!ollamaReady && <button className="button blue" disabled={busy || checking || !diagnosis} onClick={() => installComponent('ollama')}><Download size={15} />{diagnosis?.ollama?.installed ? 'Start Ollama' : 'Install Ollama'}</button>}
          <a href="https://ollama.com/download/windows" target="_blank" rel="noreferrer">Official Windows download</a>
        </div><Callout title="Already installed?">Start Ollama, then refresh this page. PaperBridge uses a local Ollama address. You can also configure a local HTTPS proxy in Settings. GPU drivers remain managed by Windows and your graphics vendor.</Callout></>}
      {page === 2 && <><Heading eyebrow="TRANSLATION MODEL" title="Choose a TranslateGemma size.">Select an installed model or download one. Choosing a translation model also updates assistant roles that followed the previous translation model.</Heading>
        <ModelMemoryGuide className="onboarding-memory" hardware={diagnosis?.hardware} storage={storage} models={knownModels} />
        {renderModels(TRANSLATION_MODELS)}<p className="onboarding-footnote">Approximate download sizes checked {MODEL_CATALOG_VERIFIED_AT}. Shared files can reduce a download. Start Ollama before downloading. You can choose another model later.</p></>}
      {page === 3 && <><Heading eyebrow={settings.pdfExtractionMode === 'mineruOnly' ? 'REQUIRED BY PARSER SETTINGS' : 'OPTIONAL · STRUCTURED PDF READING'} title="Turn PDFs into structured papers.">MinerU extracts reading order, figures, tables, formulas and text from image-only pages. The original PDF remains available.</Heading>
        <Callout title="Recommended for academic papers">Structured extraction helps with multi-column layouts and bilingual exports. Extraction quality still depends on the source PDF, especially for scanned equations and low-resolution pages.</Callout>
        <div className="onboarding-tool-card"><ReadinessRow title="MinerU parser" optional={settings.pdfExtractionMode !== 'mineruOnly'} ready={mineruReady} detail={mineruReady ? `${diagnosis.mineru.version || 'Compatible MinerU'} · ${diagnosis.mineru.runtime?.description || (diagnosis.mineru.runtime?.cuda ? 'CUDA verified in its Python environment' : diagnosis.mineru.runtime?.reason || 'CPU pipeline available')}` : parserIssue || 'A private Python environment, MinerU and parsing models can require several gigabytes.'} />
          {mineruReady && diagnosis.mineru.runtime?.checked && settings.pdfExtractionMode === 'pdfOnly' && <button className="button outline" disabled={busy || checking} onClick={() => onSettings({ pdfExtractionMode: 'mineruPreferred' })}>Use MinerU for PDFs</button>}
          <button className="button blue" disabled={busy || checking || !diagnosis} onClick={() => installComponent('mineru', Boolean(diagnosis?.mineru?.installed))}><Download size={15} />{diagnosis?.mineru?.installed ? 'Repair / update MinerU' : 'Install MinerU'}</button>
        </div>{diagnosis?.plan?.gpu?.reason && <p className="onboarding-hardware">{diagnosis.plan.gpu.reason}</p>}<Callout title="Current parser settings">{parserGuide(settings.pdfExtractionMode)}</Callout></>}
      {page === 4 && <><Heading eyebrow="OPTIONAL AI ENHANCEMENT" title="Choose an explanation model.">An assistant model is optional. Use it for Summary, Explain, and quick lookup while keeping TranslateGemma assigned to translation.</Heading>
        {renderModels(ASSISTANT_MODELS)}<Callout title="Use your translation model instead">Skipping this download keeps your current assistant selections. When a translation model is selected, missing assistant roles automatically follow it.</Callout></>}
      {page === 5 && <><Heading eyebrow="SETUP SUMMARY" title={stepsState[2].state === 'ready' ? 'Your local reader is ready.' : 'PDF reading is ready. AI setup is incomplete.'}>Select a row to review it. Reopen Getting Started from Settings → Local AI at any time.</Heading>
        <div className="onboarding-summary">
          {[1, 2, 3, 4].map(index => <button key={index} onClick={() => changePage(index)}>
            <b>{steps[index].title}</b><span>{stepsState[index].detail}</span><ChevronRight size={15} />
          </button>)}
        </div>
        <p className="onboarding-privacy">The current provider is {provider}. Change the provider and individual models in Settings → Models.</p>
        <div className="onboarding-ready-actions">
          {!hasPaper && <button className="button outline" disabled={paperBusy} onClick={() => onFinish('practice')}><BookOpen size={16} /> Try a Practice Paper</button>}
          {!busy && <button className="button ghost" onClick={() => onFinish('done')}>{hasPaper ? 'Return to reader' : 'Finish without opening a PDF'}</button>}
        </div></>}
      {error && <p className="onboarding-error" role="alert">{error}</p>}{message && <p className="onboarding-message" role="status">{message}</p>}
    </div>
      {busy && <div className="onboarding-progress" role="status"><strong>{currentProgress?.message || currentProgress?.status || (operation?.kind === 'model' ? `Downloading ${operation.id}…` : 'Local setup is running…')}</strong>
        {Number(currentProgress?.total) > 0 ? <><progress aria-label={active?.kind === 'model' ? 'Model download' : active?.kind === 'mineru' ? 'MinerU setup' : 'Ollama setup'} value={Number(currentProgress.received ?? currentProgress.completed ?? 0)} max={Number(currentProgress.total)} /><small>{progressBytes(currentProgress.received ?? currentProgress.completed)} / {progressBytes(currentProgress.total)}</small></> : <progress aria-label="Setup in progress" />}
        <button className="button danger" disabled={cancelling} onClick={cancel}><Square size={13} />{cancelling ? 'Cancelling…' : operation?.kind === 'model' || externalPull ? 'Cancel download' : 'Cancel setup'}</button>
      </div>}
    <footer className="onboarding-footer">
      {busy && <button className="button outline" title="Keep downloading while you read. Check progress in Settings → Local AI." onClick={() => onFinish('background')}>Continue in Background</button>}
      {!busy && page !== 5 && <button className="button ghost" onClick={() => onFinish('skip')}>{hasPaper ? 'Return to reader' : page < 3 ? 'Skip setup' : 'Close guide'}</button>}
      <button className="button ghost onboarding-advanced" disabled={busy} onClick={onOpenSetup}><Settings2 size={14} />Advanced setup</button>
      <span />
      {page > 0 && <button className="button outline" onClick={() => changePage(page - 1)}>Back</button>}
      {page < 5 && <button className="button outline" disabled={paperBusy} onClick={() => onFinish('openPdf')}>Open PDF…</button>}
      <button className="button blue" aria-keyshortcuts="Enter" disabled={page === 5 && paperBusy} title={page === 0 ? 'Set up local AI' : undefined}
        onClick={() => page === 5 ? onFinish('openPdf') : changePage(page + 1)}>{page === 5 ? 'Finish & Open PDF' : 'Continue'}<ArrowRight size={15} /></button>
    </footer></div>
  </section>;
}
