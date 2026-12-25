import React from 'react';
import { ChevronDown, Image, Sigma, Table2 } from 'lucide-react';
import { ReaderActionsMenu } from './ReaderBlockActions.jsx';
import './reader-resource-links.css';

function ResourceIcon({ kind }) {
  const Icon = kind === 'image' ? Image : kind === 'table' ? Table2 : Sigma;
  return <Icon size={15} aria-hidden="true" />;
}

export function ReaderResourceLabel({ label }) {
  const kind = label.startsWith('Figure ') ? 'image' : label.startsWith('Table ') ? 'table' : 'formula';
  return <div className="reader-resource-label"><ResourceIcon kind={kind} />{label}</div>;
}

export function ReaderResourceLinks({ links, onJump }) {
  const more = `More (${links.length - 2})`;
  const help = link => `Show ${link.label} in this paper. Use Ctrl+[ to return.`;
  return <div className="reader-resource-links" role="group" aria-label="Resources in this paragraph"
    onClick={event => event.stopPropagation()} onMouseUp={event => event.stopPropagation()}>
    {links.slice(0, 2).map(link => <button type="button" key={link.id} title={help(link)} onClick={() => onJump(link)}>
      <ResourceIcon kind={link.kind} />{link.label}
    </button>)}
    {links.length > 2 && <ReaderActionsMenu menuLabel={more} triggerContent={<>{more}<ChevronDown size={13} aria-hidden="true" /></>}>
      {choose => links.slice(2).map(link => <button key={link.id} type="button" role="menuitem" tabIndex={-1}
        title={help(link)} onClick={() => choose(() => onJump(link))}>{link.label}</button>)}
    </ReaderActionsMenu>}
  </div>;
}
