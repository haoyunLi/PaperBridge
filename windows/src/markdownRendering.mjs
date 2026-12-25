import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import rehypeKatex from 'rehype-katex';
import { remarkTeXDelimiters } from './texDelimiters.mjs';
import { rehypeHTMLEquations } from './htmlEquations.mjs';
import { rehypeHeadingFragments } from './markdownLinks.mjs';

// A strip of panels can contain whitespace, but even one word of surrounding
// prose makes it a paragraph that must remain available for translation.
export function panelImages(node) {
  if (node?.type !== 'paragraph') return null;
  const images = [];
  for (const child of node.children) {
    if (child.type === 'image' || child.type === 'imageReference') images.push(child);
    else if (child.type !== 'break' && !(child.type === 'text' && !child.value.trim())) return null;
  }
  return images.length ? images : null;
}

function remarkFigureCaptions() {
  function visit(node) {
    if (!node.children) return;
    node.children = node.children.flatMap(child => {
      const images = panelImages(child);
      if (!images?.some(image => image.alt)) {
        visit(child);
        return child;
      }
      return images.map(image => {
        const children = [image];
        if (image.alt) children.push({ type: 'paragraph', data: { hName: 'figcaption' }, children: [{ type: 'text', value: image.alt }] });
        return { type: 'paragraph', data: { hName: 'figure' }, children };
      });
    });
  }
  return visit;
}

export const markdownPlugins = [remarkGfm, remarkMath, remarkTeXDelimiters, remarkFigureCaptions];
const markdownSchema = {
  ...defaultSchema,
  tagNames: [...defaultSchema.tagNames, 'caption', 'colgroup', 'col', 'figure', 'figcaption'],
  attributes: { ...defaultSchema.attributes, code: [['className', /^language-./, 'math-inline', 'math-display']] },
  protocols: { ...defaultSchema.protocols, src: [...(defaultSchema.protocols?.src || []), 'data'] }
};
export const rehypePlugins = [rehypeRaw, [rehypeSanitize, markdownSchema], rehypeHeadingFragments, rehypeHTMLEquations, rehypeKatex];

const processor = unified().use(remarkParse).use(markdownPlugins)
  .use(remarkRehype, { allowDangerousHtml: true }).use(rehypePlugins);
const tableParents = new Set(['table', 'thead', 'tbody', 'tfoot', 'tr', 'colgroup']);
const generatedViews = new Map();

function collectText(node, parentTag, parts) {
  if (node.type === 'text') {
    // The JSX renderer drops whitespace-only children of table structural elements.
    if (!tableParents.has(parentTag) || /[^\t\n\r\f ]/.test(node.value)) parts.push(node.value);
    return;
  }
  if (node.properties?.className?.includes('katex-mathml') || node.properties?.dataSelectionIgnore != null) return;
  for (const child of node.children || []) collectText(child, node.tagName, parts);
}

// A regenerated draft may change formatting while keeping a visible quote.
// Keep only the latest projection for each of the three generated document views.
export function generatedViewText(scope, markdown) {
  const cached = generatedViews.get(scope);
  if (cached?.markdown === markdown) return cached.text;
  const text = renderedMarkdownText(markdown);
  generatedViews.set(scope, { markdown, text });
  return text;
}

export function parseMarkdown(markdown) {
  return processor.parse(markdown);
}

export function renderedMarkdownText(markdown) {
  const parts = [];
  collectText(processor.runSync(parseMarkdown(markdown), markdown), undefined, parts);
  return parts.join('');
}
