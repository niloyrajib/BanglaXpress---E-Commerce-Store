import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronDown,
  Code2,
  Eraser,
  Highlighter,
  Image as ImageIcon,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link2,
  List,
  ListOrdered,
  Maximize2,
  Minus,
  Quote,
  Redo2,
  Replace,
  Search,
  Smile,
  Strikethrough,
  Subscript,
  Superscript,
  Table as TableIcon,
  Type,
  Underline,
  Undo2,
  Unlink,
  Upload,
  X
} from 'lucide-react';
import {
  normalizeDescriptionToHtml,
  sanitizeRichHtml,
  stripHtmlToText
} from '../../utils/richText';

interface RichTextDescriptionEditorProps {
  value: string;
  onChange: (nextHtml: string) => void;
  placeholder?: string;
}

type ActivePopover =
  | null
  | 'blockStyle'
  | 'fontFamily'
  | 'fontSize'
  | 'textColor'
  | 'highlightColor'
  | 'caseTransform'
  | 'lineSpacing'
  | 'link'
  | 'image'
  | 'table'
  | 'symbols'
  | 'findReplace';

const BLOCK_STYLE_OPTIONS = [
  {
    value: 'p',
    label: 'Paragraph',
    previewClass: 'text-xs font-normal text-gray-800',
    inlineStyle: 'font-size: 14px; font-weight: 400; font-style: normal;'
  },
  {
    value: 'h1',
    label: 'Heading 1',
    previewClass: 'text-base font-bold text-gray-900',
    inlineStyle: 'font-size: 24px; font-weight: 700;'
  },
  {
    value: 'h2',
    label: 'Heading 2',
    previewClass: 'text-sm font-bold text-gray-900',
    inlineStyle: 'font-size: 20px; font-weight: 700;'
  },
  {
    value: 'h3',
    label: 'Heading 3',
    previewClass: 'text-xs font-semibold text-gray-900',
    inlineStyle: 'font-size: 18px; font-weight: 600;'
  },
  {
    value: 'h4',
    label: 'Heading 4',
    previewClass: 'text-xs font-semibold text-gray-700',
    inlineStyle: 'font-size: 16px; font-weight: 600;'
  },
  {
    value: 'blockquote',
    label: 'Quote',
    previewClass: 'text-xs italic text-emerald-800 border-l-2 border-emerald-600 pl-2',
    inlineStyle:
      'border-left: 3px solid #008060; background-color: rgba(16, 185, 129, 0.08); padding: 1px 6px; font-style: italic; border-radius: 3px;'
  }
];

const TEXT_COLORS = [
  '#111827',
  '#374151',
  '#6B7280',
  '#DC2626',
  '#E11D48',
  '#EA580C',
  '#D97706',
  '#16A34A',
  '#008060',
  '#0D9488',
  '#0284C7',
  '#2563EB',
  '#4F46E5',
  '#7C3AED',
  '#9333EA',
  '#DB2777'
];

const HIGHLIGHT_COLORS = [
  '#FEF08A',
  '#FDE68A',
  '#BBF7D0',
  '#A7F3D0',
  '#BAE6FD',
  '#DDD6FE',
  '#FBCFE8',
  '#FED7AA',
  '#FECACA',
  '#E5E7EB'
];

const FONT_FAMILIES = [
  { label: 'Default Font', value: '' },
  { label: 'Sans Serif', value: 'Inter, system-ui, -apple-system, sans-serif' },
  { label: 'Hind Siliguri (Bangla)', value: '"Hind Siliguri", "Noto Sans Bengali", sans-serif' },
  { label: 'Serif (Georgia)', value: 'Georgia, Cambria, "Times New Roman", serif' },
  { label: 'Monospace', value: '"Courier New", Courier, monospace' }
];

const FONT_SIZES = ['12px', '13px', '14px', '16px', '18px', '20px', '24px', '28px', '32px'];

const LINE_SPACINGS = [
  { label: '1.0 (Compact)', value: '1.0' },
  { label: '1.15 (Single)', value: '1.15' },
  { label: '1.5 (Default)', value: '1.5' },
  { label: '1.8 (Relaxed)', value: '1.8' },
  { label: '2.0 (Double)', value: '2.0' }
];

const QUICK_SYMBOLS = [
  '✓',
  '✔',
  '★',
  '⚡',
  '🔥',
  '🚚',
  '🛡️',
  '৳',
  '•',
  '→',
  '📞',
  '💬',
  '©',
  '®',
  '™',
  '°',
  '±',
  '×'
];

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeUrlInput(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('mailto:') ||
    trimmed.startsWith('tel:') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('#')
  ) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

export const RichTextDescriptionEditor: React.FC<RichTextDescriptionEditorProps> = ({
  value,
  onChange,
  placeholder = 'Write product overview, highlights, and features...'
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const imageUploadInputRef = useRef<HTMLInputElement>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const lastEmittedValueRef = useRef<string>('');

  // Active formatting states synced to cursor/selection
  const [blockFormat, setBlockFormat] = useState<string>('p');
  const [activeFontFamily, setActiveFontFamily] = useState<string>('');
  const [activeFontSize, setActiveFontSize] = useState<string>('14px');
  const [activeTextColor, setActiveTextColor] = useState<string>('#111827');
  const [activeHighlightColor, setActiveHighlightColor] = useState<string>('#FEF08A');
  const [activeFormats, setActiveFormats] = useState({
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    subscript: false,
    superscript: false,
    ul: false,
    ol: false,
    alignLeft: true,
    alignCenter: false,
    alignRight: false,
    alignJustify: false,
    inLink: false,
    inTable: false
  });

  // Popovers & UI modes
  const [openPopover, setOpenPopover] = useState<ActivePopover>(null);
  const [isSourceMode, setIsSourceMode] = useState<boolean>(false);
  const [sourceHtml, setSourceHtml] = useState<string>('');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  // Link popover state
  const [linkText, setLinkText] = useState<string>('');
  const [linkUrl, setLinkUrl] = useState<string>('');
  const [linkNewTab, setLinkNewTab] = useState<boolean>(true);

  // Image popover state
  const [imageTab, setImageTab] = useState<'upload' | 'url'>('upload');
  const [imageUrl, setImageUrl] = useState<string>('');
  const [imageAlt, setImageAlt] = useState<string>('');
  const [imageWidth, setImageWidth] = useState<string>('100%');
  const [imageError, setImageError] = useState<string>('');

  // Table picker state
  const [tableHover, setTableHover] = useState<{ rows: number; cols: number }>({
    rows: 3,
    cols: 3
  });
  const [tableHeaderRow, setTableHeaderRow] = useState<boolean>(true);

  // Find & Replace state
  const [findQuery, setFindQuery] = useState<string>('');
  const [replaceQuery, setReplaceQuery] = useState<string>('');
  const [matchCase, setMatchCase] = useState<boolean>(false);
  const [findStatus, setFindStatus] = useState<string>('');

  // Initialize and sync external value changes (without breaking typing caret)
  useEffect(() => {
    const normalized = normalizeDescriptionToHtml(value || '');
    if (isSourceMode) {
      if (value !== lastEmittedValueRef.current) {
        setSourceHtml(normalized);
        lastEmittedValueRef.current = value;
      }
      return;
    }

    const editor = editorRef.current;
    if (!editor) return;

    const isFocused = document.activeElement === editor;
    if (value !== lastEmittedValueRef.current && (!isFocused || editor.innerHTML === '')) {
      editor.innerHTML = normalized;
      lastEmittedValueRef.current = value;
    } else if (editor.innerHTML === '' && normalized) {
      editor.innerHTML = normalized;
      lastEmittedValueRef.current = value;
    }
  }, [value, isSourceMode]);

  // Close popovers when clicking outside & exit popovers / fullscreen on Escape
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        openPopover &&
        openPopover !== 'findReplace' &&
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpenPopover(null);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (openPopover) {
        setOpenPopover(null);
      } else if (isFullscreen) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [openPopover, isFullscreen]);

  // Live Word & Character count
  const { wordCount, charCount, isEmpty } = useMemo(() => {
    const plain = stripHtmlToText(value || '');
    const words = plain ? plain.split(/\s+/).filter(Boolean).length : 0;
    const hasMedia = /<(img|table|hr)\b/i.test(value || '');
    return {
      wordCount: words,
      charCount: plain.length,
      isEmpty: !plain && !hasMedia
    };
  }, [value]);

  const saveSelection = () => {
    const editor = editorRef.current;
    const sel = window.getSelection();
    if (!editor || !sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (editor.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
    }
  };

  const restoreSelection = (): boolean => {
    const editor = editorRef.current;
    if (!editor) return false;
    editor.focus({ preventScroll: true });
    const sel = window.getSelection();
    if (!sel) return false;

    if (savedRangeRef.current) {
      try {
        sel.removeAllRanges();
        sel.addRange(savedRangeRef.current);
        return true;
      } catch {
        // fallback to end of editor
      }
    }

    const range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
    savedRangeRef.current = range.cloneRange();
    return true;
  };

  const emitEditorHtml = () => {
    const editor = editorRef.current;
    if (!editor) return;
    const cleaned = sanitizeRichHtml(editor.innerHTML);
    lastEmittedValueRef.current = cleaned;
    onChange(cleaned);
  };

  const findClosestElement = (tagNames: string[]): HTMLElement | null => {
    const editor = editorRef.current;
    const sel = window.getSelection();
    if (!editor || !sel || sel.rangeCount === 0) return null;
    let node: Node | null = sel.anchorNode;
    while (node && node !== editor) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as HTMLElement;
        if (tagNames.includes(el.tagName.toUpperCase())) {
          return el;
        }
      }
      node = node.parentNode;
    }
    return null;
  };

  const findStyledInlineSpan = (): HTMLElement | null => {
    const editor = editorRef.current;
    const sel = window.getSelection();
    if (!editor || !sel || sel.rangeCount === 0) return null;
    let node: Node | null = sel.anchorNode;
    while (node && node !== editor) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as HTMLElement;
        if (el.tagName === 'SPAN' && el.hasAttribute('data-bx-style')) {
          return el;
        }
      }
      node = node.parentNode;
    }
    return null;
  };

  const syncToolbarState = () => {
    const editor = editorRef.current;
    if (!editor) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !editor.contains(sel.anchorNode)) return;

    saveSelection();

    const inlineStyled = findStyledInlineSpan();
    if (inlineStyled) {
      setBlockFormat(inlineStyled.getAttribute('data-bx-style') || 'p');
    } else {
      const blockEl = findClosestElement(['H1', 'H2', 'H3', 'H4', 'BLOCKQUOTE', 'P', 'DIV']);
      if (blockEl) {
        const tag = blockEl.tagName.toLowerCase();
        setBlockFormat(tag === 'div' ? 'p' : tag);
      } else {
        setBlockFormat('p');
      }
    }

    const anchorEl =
      sel.anchorNode?.nodeType === Node.ELEMENT_NODE
        ? (sel.anchorNode as HTMLElement)
        : sel.anchorNode?.parentElement;

    if (anchorEl && editor.contains(anchorEl)) {
      const computed = window.getComputedStyle(anchorEl);
      const pxSize = Math.round(parseFloat(computed.fontSize || '14'));
      const closestSize =
        FONT_SIZES.find((s) => parseInt(s, 10) === pxSize) || `${pxSize}px`;
      setActiveFontSize(FONT_SIZES.includes(closestSize) ? closestSize : '14px');

      const compFamily = (computed.fontFamily || '').toLowerCase();
      const matchedFamily = FONT_FAMILIES.find(
        (f) => f.value && compFamily.includes(f.value.split(',')[0].replace(/"/g, '').trim().toLowerCase())
      );
      setActiveFontFamily(matchedFamily ? matchedFamily.value : '');
    }

    const inLink = Boolean(findClosestElement(['A']));
    const inTable = Boolean(findClosestElement(['TD', 'TH', 'TABLE']));

    setActiveFormats({
      bold: document.queryCommandState('bold'),
      italic: document.queryCommandState('italic'),
      underline: document.queryCommandState('underline'),
      strike: document.queryCommandState('strikeThrough'),
      subscript: document.queryCommandState('subscript'),
      superscript: document.queryCommandState('superscript'),
      ul: document.queryCommandState('insertUnorderedList'),
      ol: document.queryCommandState('insertOrderedList'),
      alignLeft: document.queryCommandState('justifyLeft'),
      alignCenter: document.queryCommandState('justifyCenter'),
      alignRight: document.queryCommandState('justifyRight'),
      alignJustify: document.queryCommandState('justifyFull'),
      inLink,
      inTable
    });
  };

  useEffect(() => {
    const onSelectionChange = () => {
      if (document.activeElement === editorRef.current) {
        syncToolbarState();
      }
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  }, []);

  const runExecCommand = (command: string, val?: string) => {
    if (isSourceMode) return;
    restoreSelection();
    document.execCommand('styleWithCSS', false, 'true');
    document.execCommand(command, false, val);
    saveSelection();
    syncToolbarState();
    emitEditorHtml();
  };

  const unwrapElementPreservingChildren = (el: Element) => {
    const parent = el.parentNode;
    if (!parent) return;
    while (el.firstChild) {
      parent.insertBefore(el.firstChild, el);
    }
    parent.removeChild(el);
  };

  const handleBlockChange = (nextTag: string) => {
    const editor = editorRef.current;
    setBlockFormat(nextTag);
    setOpenPopover(null);
    if (!editor || isSourceMode) return;

    restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);

    const styleMeta = BLOCK_STYLE_OPTIONS.find((opt) => opt.value === nextTag) || BLOCK_STYLE_OPTIONS[0];
    const selectedText = range.toString().trim();

    // Locate enclosing block(s)
    const getEnclosingBlock = (node: Node | null): HTMLElement | null => {
      let cur = node;
      while (cur && cur !== editor) {
        if (
          cur.nodeType === Node.ELEMENT_NODE &&
          ['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'BLOCKQUOTE', 'LI'].includes(
            (cur as Element).tagName.toUpperCase()
          )
        ) {
          return cur as HTMLElement;
        }
        cur = cur.parentNode;
      }
      return null;
    };

    const startBlock = getEnclosingBlock(range.startContainer);
    const endBlock = getEnclosingBlock(range.endContainer);

    // Check if user selected an individual word or partial sentence inside a single block
    const isSingleBlockPartialSelection =
      !range.collapsed &&
      selectedText.length > 0 &&
      startBlock !== null &&
      startBlock === endBlock &&
      (startBlock.textContent || '').trim().length > selectedText.length;

    if (isSingleBlockPartialSelection && startBlock) {
      // Apply style strictly to the highlighted word or sentence
      const frag = range.extractContents();
      frag.querySelectorAll('span[data-bx-style]').forEach((nested) => {
        unwrapElementPreservingChildren(nested);
      });

      const parentBlockTag = startBlock.tagName.toLowerCase();
      const parentInlineSpan = findStyledInlineSpan();

      if (nextTag === 'p' && !['h1', 'h2', 'h3', 'h4', 'blockquote'].includes(parentBlockTag)) {
        if (
          parentInlineSpan &&
          (parentInlineSpan.textContent || '').trim() === selectedText
        ) {
          // Completely unwrap the inline style span if the whole span was selected
          const wrapper = document.createDocumentFragment();
          const markerSpan = document.createElement('span');
          markerSpan.appendChild(frag);
          wrapper.appendChild(markerSpan);
          parentInlineSpan.replaceWith(markerSpan);
          const nextRange = document.createRange();
          nextRange.selectNodeContents(markerSpan);
          unwrapElementPreservingChildren(markerSpan);
          sel.removeAllRanges();
          sel.addRange(nextRange);
          savedRangeRef.current = nextRange.cloneRange();
        } else {
          const span = document.createElement('span');
          span.setAttribute('data-bx-style', 'p');
          span.setAttribute('style', styleMeta.inlineStyle);
          span.appendChild(frag);
          range.insertNode(span);
          const nextRange = document.createRange();
          nextRange.selectNodeContents(span);
          sel.removeAllRanges();
          sel.addRange(nextRange);
          savedRangeRef.current = nextRange.cloneRange();
        }
      } else {
        const span = document.createElement('span');
        span.setAttribute('data-bx-style', nextTag);
        span.setAttribute('style', styleMeta.inlineStyle);
        span.appendChild(frag);
        range.insertNode(span);

        const nextRange = document.createRange();
        nextRange.selectNodeContents(span);
        sel.removeAllRanges();
        sel.addRange(nextRange);
        savedRangeRef.current = nextRange.cloneRange();
      }

      syncToolbarState();
      emitEditorHtml();
      return;
    }

    // Full-paragraph / multi-paragraph / caret block conversion
    const blocksToConvert = new Set<HTMLElement>();
    editor.querySelectorAll('p, div, h1, h2, h3, h4, blockquote').forEach((node) => {
      if (node !== editor && range.intersectsNode(node)) {
        blocksToConvert.add(node as HTMLElement);
      }
    });

    if (blocksToConvert.size === 0 && startBlock && startBlock.tagName !== 'LI') {
      blocksToConvert.add(startBlock);
    }

    if (blocksToConvert.size > 0) {
      const convertedEls: HTMLElement[] = [];
      blocksToConvert.forEach((oldEl) => {
        if (!editor.contains(oldEl)) return;
        const newEl = document.createElement(nextTag);
        if (oldEl.style.textAlign) newEl.style.textAlign = oldEl.style.textAlign;
        if (oldEl.style.lineHeight) newEl.style.lineHeight = oldEl.style.lineHeight;
        while (oldEl.firstChild) {
          newEl.appendChild(oldEl.firstChild);
        }
        newEl.querySelectorAll('span[data-bx-style]').forEach((s) => {
          unwrapElementPreservingChildren(s);
        });
        oldEl.parentNode?.replaceChild(newEl, oldEl);
        convertedEls.push(newEl);
      });

      if (convertedEls.length > 0) {
        const nextRange = document.createRange();
        if (range.collapsed) {
          nextRange.selectNodeContents(convertedEls[0]);
          nextRange.collapse(false);
        } else {
          nextRange.setStartBefore(convertedEls[0]);
          nextRange.setEndAfter(convertedEls[convertedEls.length - 1]);
        }
        sel.removeAllRanges();
        sel.addRange(nextRange);
        savedRangeRef.current = nextRange.cloneRange();
      }
    } else {
      document.execCommand('formatBlock', false, `<${nextTag.toUpperCase()}>`);
    }

    saveSelection();
    syncToolbarState();
    emitEditorHtml();
  };

  const applyInlineStyleToSelection = (styleProp: 'fontSize' | 'fontFamily', cssValue: string) => {
    const editor = editorRef.current;
    setOpenPopover(null);
    if (!editor || isSourceMode) return;
    restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;

    const range = sel.getRangeAt(0);
    if (range.collapsed) {
      const span = document.createElement('span');
      if (cssValue) {
        span.style[styleProp] = cssValue;
      }
      const zwsp = document.createTextNode('\u200B');
      span.appendChild(zwsp);
      range.insertNode(span);
      const nextRange = document.createRange();
      nextRange.setStart(zwsp, 1);
      nextRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(nextRange);
      savedRangeRef.current = nextRange.cloneRange();
      emitEditorHtml();
      return;
    }

    // Use execCommand fontName / fontSize as a marker then rewrite <font> to clean <span>
    document.execCommand('styleWithCSS', false, 'false');
    if (styleProp === 'fontSize') {
      document.execCommand('fontSize', false, '7');
      editor.querySelectorAll('font[size="7"]').forEach((fontEl) => {
        const span = document.createElement('span');
        span.style.fontSize = cssValue;
        while (fontEl.firstChild) {
          span.appendChild(fontEl.firstChild);
        }
        fontEl.parentNode?.replaceChild(span, fontEl);
      });
    } else {
      const marker = '__BX_FONT_MARKER__';
      document.execCommand('fontName', false, marker);
      editor.querySelectorAll(`font[face="${marker}"], span`).forEach((el) => {
        const htmlEl = el as HTMLElement;
        if (el.tagName === 'FONT' && el.getAttribute('face') === marker) {
          const span = document.createElement('span');
          if (cssValue) span.style.fontFamily = cssValue;
          while (el.firstChild) {
            span.appendChild(el.firstChild);
          }
          el.parentNode?.replaceChild(span, el);
        } else if (htmlEl.style?.fontFamily?.includes(marker)) {
          htmlEl.style.fontFamily = cssValue || '';
        }
      });
    }

    saveSelection();
    syncToolbarState();
    emitEditorHtml();
  };

  const applyLineSpacing = (lineHeight: string) => {
    const editor = editorRef.current;
    if (!editor || isSourceMode) return;
    restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;

    const range = sel.getRangeAt(0);
    const blockTags = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'LI', 'BLOCKQUOTE']);
    const blocksToUpdate = new Set<HTMLElement>();

    const allBlocks = editor.querySelectorAll('p, div, h1, h2, h3, h4, li, blockquote');
    allBlocks.forEach((node) => {
      try {
        if (range.intersectsNode(node) && node !== editor) {
          blocksToUpdate.add(node as HTMLElement);
        }
      } catch {
        // ignore cross-boundary check errors
      }
    });

    if (blocksToUpdate.size === 0) {
      let cur: Node | null = range.commonAncestorContainer;
      while (cur && cur !== editor) {
        if (cur.nodeType === Node.ELEMENT_NODE && blockTags.has((cur as Element).tagName)) {
          blocksToUpdate.add(cur as HTMLElement);
          break;
        }
        cur = cur.parentNode;
      }
    }

    if (blocksToUpdate.size === 0) {
      document.execCommand('formatBlock', false, '<P>');
      const pEl = findClosestElement(['P']);
      if (pEl) blocksToUpdate.add(pEl);
    }

    blocksToUpdate.forEach((el) => {
      el.style.lineHeight = lineHeight;
    });

    setOpenPopover(null);
    saveSelection();
    emitEditorHtml();
  };

  const applyCaseTransform = (mode: 'upper' | 'lower' | 'title') => {
    const editor = editorRef.current;
    if (!editor || isSourceMode) return;
    restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (range.collapsed) {
      setOpenPopover(null);
      return;
    }

    const transformText = (txt: string) => {
      if (mode === 'upper') return txt.toUpperCase();
      if (mode === 'lower') return txt.toLowerCase();
      return txt.replace(/\b\w/g, (c) => c.toUpperCase());
    };

    const fragment = range.extractContents();
    const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT);
    const textNodes: Text[] = [];
    let current = walker.nextNode();
    while (current) {
      textNodes.push(current as Text);
      current = walker.nextNode();
    }
    textNodes.forEach((tn) => {
      tn.textContent = transformText(tn.textContent || '');
    });

    range.insertNode(fragment);
    sel.removeAllRanges();
    sel.addRange(range);
    savedRangeRef.current = range.cloneRange();
    setOpenPopover(null);
    emitEditorHtml();
  };

  const handleApplyTextColor = (hex: string | null) => {
    if (isSourceMode) return;
    restoreSelection();
    document.execCommand('styleWithCSS', false, 'true');
    if (hex === null) {
      document.execCommand('foreColor', false, '#1F2937');
      setActiveTextColor('#111827');
    } else {
      document.execCommand('foreColor', false, hex);
      setActiveTextColor(hex);
    }
    setOpenPopover(null);
    saveSelection();
    emitEditorHtml();
  };

  const handleApplyHighlightColor = (hex: string | null) => {
    if (isSourceMode) return;
    restoreSelection();
    document.execCommand('styleWithCSS', false, 'true');
    if (hex === null) {
      document.execCommand('hiliteColor', false, 'transparent');
    } else {
      document.execCommand('hiliteColor', false, hex);
      setActiveHighlightColor(hex);
    }
    setOpenPopover(null);
    saveSelection();
    emitEditorHtml();
  };

  const handleOpenLinkPopover = () => {
    if (isSourceMode) return;
    saveSelection();
    const sel = window.getSelection();
    const anchor = findClosestElement(['A']) as HTMLAnchorElement | null;

    if (anchor) {
      setLinkUrl(anchor.getAttribute('href') || '');
      setLinkText(anchor.textContent || '');
      setLinkNewTab(anchor.getAttribute('target') === '_blank');
    } else {
      setLinkUrl('');
      setLinkText(sel?.toString() || '');
      setLinkNewTab(true);
    }

    setOpenPopover((prev) => (prev === 'link' ? null : 'link'));
  };

  const handleInsertOrUpdateLink = (e: React.FormEvent) => {
    e.preventDefault();
    const editor = editorRef.current;
    if (!editor) return;

    const finalUrl = normalizeUrlInput(linkUrl);
    if (!finalUrl) return;

    restoreSelection();
    const existingAnchor = findClosestElement(['A']) as HTMLAnchorElement | null;

    if (existingAnchor) {
      existingAnchor.setAttribute('href', finalUrl);
      if (linkText.trim()) existingAnchor.textContent = linkText.trim();
      if (linkNewTab) {
        existingAnchor.setAttribute('target', '_blank');
        existingAnchor.setAttribute('rel', 'noopener noreferrer');
      } else {
        existingAnchor.removeAttribute('target');
        existingAnchor.removeAttribute('rel');
      }
    } else {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        const displayLabel = linkText.trim() || finalUrl;
        const a = document.createElement('a');
        a.setAttribute('href', finalUrl);
        if (linkNewTab) {
          a.setAttribute('target', '_blank');
          a.setAttribute('rel', 'noopener noreferrer');
        }
        a.textContent = displayLabel;

        range.deleteContents();
        range.insertNode(a);

        // Move caret immediately after the inserted link
        const space = document.createTextNode(' ');
        a.after(space);
        const afterRange = document.createRange();
        afterRange.setStartAfter(space);
        afterRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(afterRange);
        savedRangeRef.current = afterRange.cloneRange();
      }
    }

    setOpenPopover(null);
    syncToolbarState();
    emitEditorHtml();
  };

  const handleRemoveLink = () => {
    restoreSelection();
    document.execCommand('unlink', false);
    setOpenPopover(null);
    syncToolbarState();
    emitEditorHtml();
  };

  const insertHtmlNodeAtCursor = (node: HTMLElement, appendParagraphAfter = true) => {
    const editor = editorRef.current;
    if (!editor) return;
    restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;

    const range = sel.getRangeAt(0);
    range.deleteContents();
    range.insertNode(node);

    const afterRange = document.createRange();
    if (appendParagraphAfter) {
      const p = document.createElement('p');
      p.innerHTML = '<br>';
      node.after(p);
      afterRange.setStart(p, 0);
    } else {
      const space = document.createTextNode(' ');
      node.after(space);
      afterRange.setStartAfter(space);
    }
    afterRange.collapse(true);
    sel.removeAllRanges();
    sel.addRange(afterRange);
    savedRangeRef.current = afterRange.cloneRange();
    emitEditorHtml();
  };

  const insertImageDataUrlOrSrc = (src: string, alt: string, widthPct: string) => {
    const img = document.createElement('img');
    img.setAttribute('src', src);
    img.setAttribute('alt', alt || 'Product detail image');
    img.style.width = widthPct === 'Auto' ? 'auto' : widthPct;
    img.style.maxWidth = '100%';
    img.style.height = 'auto';
    insertHtmlNodeAtCursor(img, true);
    setOpenPopover(null);
    setImageUrl('');
    setImageAlt('');
    setImageError('');
  };

  const handleDescriptionImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setImageError('Please select a valid image file (PNG, JPG, WEBP, GIF).');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      // Compress/resize very large images cleanly via canvas so localStorage stays healthy
      if (file.size > 450 * 1024 && file.type !== 'image/gif') {
        const tempImg = new Image();
        tempImg.onload = () => {
          const maxDim = 1200;
          const scale = Math.min(1, maxDim / Math.max(tempImg.width, tempImg.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(tempImg.width * scale);
          canvas.height = Math.round(tempImg.height * scale);
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(tempImg, 0, 0, canvas.width, canvas.height);
            const compressed = canvas.toDataURL('image/webp', 0.85);
            insertImageDataUrlOrSrc(compressed, imageAlt || file.name, imageWidth);
          } else {
            insertImageDataUrlOrSrc(reader.result as string, imageAlt || file.name, imageWidth);
          }
        };
        tempImg.src = reader.result;
      } else {
        insertImageDataUrlOrSrc(reader.result, imageAlt || file.name, imageWidth);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleInsertImageFromUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = imageUrl.trim();
    if (!trimmed) {
      setImageError('Please enter a valid image URL.');
      return;
    }
    const normalized = normalizeUrlInput(trimmed);
    insertImageDataUrlOrSrc(normalized, imageAlt, imageWidth);
  };

  const handleInsertTable = (rows: number, cols: number) => {
    if (isSourceMode) return;
    const table = document.createElement('table');
    table.style.width = '100%';
    table.style.borderCollapse = 'collapse';

    if (tableHeaderRow && rows > 0) {
      const thead = document.createElement('thead');
      const tr = document.createElement('tr');
      for (let c = 0; c < cols; c++) {
        const th = document.createElement('th');
        th.textContent = `Feature ${c + 1}`;
        th.style.border = '1px solid #d1d5db';
        th.style.padding = '8px 10px';
        thead.appendChild(tr);
        tr.appendChild(th);
      }
      table.appendChild(thead);
    }

    const tbody = document.createElement('tbody');
    const bodyRows = tableHeaderRow ? Math.max(1, rows - 1) : rows;
    for (let r = 0; r < bodyRows; r++) {
      const tr = document.createElement('tr');
      for (let c = 0; c < cols; c++) {
        const td = document.createElement('td');
        td.innerHTML = '&nbsp;';
        td.style.border = '1px solid #d1d5db';
        td.style.padding = '8px 10px';
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);

    insertHtmlNodeAtCursor(table, true);
    setOpenPopover(null);
  };

  const handleTableAction = (action: 'addRow' | 'addCol' | 'deleteRow' | 'deleteTable') => {
    const cell = findClosestElement(['TD', 'TH']) as HTMLTableCellElement | null;
    const table = findClosestElement(['TABLE']) as HTMLTableElement | null;
    if (!table) return;

    if (action === 'deleteTable') {
      table.remove();
      syncToolbarState();
      emitEditorHtml();
      return;
    }

    const row = cell?.parentElement as HTMLTableRowElement | null;
    if (action === 'addRow' && row) {
      const newRow = document.createElement('tr');
      const colCount = row.children.length || 2;
      for (let i = 0; i < colCount; i++) {
        const td = document.createElement('td');
        td.innerHTML = '&nbsp;';
        td.style.border = '1px solid #d1d5db';
        td.style.padding = '8px 10px';
        newRow.appendChild(td);
      }
      row.after(newRow);
    } else if (action === 'addCol') {
      Array.from(table.rows).forEach((r) => {
        const isHeader = r.parentElement?.tagName === 'THEAD' || r.cells[0]?.tagName === 'TH';
        const newCell = document.createElement(isHeader ? 'th' : 'td');
        newCell.innerHTML = isHeader ? 'Header' : '&nbsp;';
        newCell.style.border = '1px solid #d1d5db';
        newCell.style.padding = '8px 10px';
        r.appendChild(newCell);
      });
    } else if (action === 'deleteRow' && row) {
      if (table.rows.length <= 1) {
        table.remove();
      } else {
        row.remove();
      }
    }

    syncToolbarState();
    emitEditorHtml();
  };

  const handleInsertHorizontalRule = () => {
    if (isSourceMode) return;
    const hr = document.createElement('hr');
    insertHtmlNodeAtCursor(hr, true);
  };

  const handleInsertSymbol = (symbol: string) => {
    if (isSourceMode) return;
    restoreSelection();
    document.execCommand('insertText', false, symbol);
    setOpenPopover(null);
    saveSelection();
    emitEditorHtml();
  };

  const handleClearFormatting = () => {
    const editor = editorRef.current;
    if (!editor || isSourceMode) return;
    restoreSelection();
    const sel = window.getSelection();
    const range = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
    const selectedText = range?.toString().trim() || '';
    const blockEl = findClosestElement(['H1', 'H2', 'H3', 'H4', 'BLOCKQUOTE', 'P', 'DIV', 'LI']);
    const isPartialWordOrSentence =
      range &&
      !range.collapsed &&
      selectedText.length > 0 &&
      blockEl &&
      (blockEl.textContent || '').trim().length > selectedText.length;

    document.execCommand('removeFormat', false);
    const activeInlineSpan = findStyledInlineSpan();
    if (activeInlineSpan) {
      unwrapElementPreservingChildren(activeInlineSpan);
    }

    if (!isPartialWordOrSentence && blockEl && blockEl !== editor && blockEl.tagName !== 'LI') {
      const p = document.createElement('p');
      while (blockEl.firstChild) {
        p.appendChild(blockEl.firstChild);
      }
      p.querySelectorAll('span[data-bx-style]').forEach((s) => {
        unwrapElementPreservingChildren(s);
      });
      blockEl.parentNode?.replaceChild(p, blockEl);
    }

    saveSelection();
    syncToolbarState();
    emitEditorHtml();
  };

  const handleReplaceInEditor = (replaceAll: boolean) => {
    const editor = editorRef.current;
    if (!editor || !findQuery) {
      setFindStatus('Enter text to find first.');
      return;
    }

    const flags = matchCase ? (replaceAll ? 'g' : '') : replaceAll ? 'gi' : 'i';
    const regex = new RegExp(escapeRegExp(findQuery), flags);
    let matchesCount = 0;

    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    const textNodes: Text[] = [];
    let current = walker.nextNode();
    while (current) {
      textNodes.push(current as Text);
      current = walker.nextNode();
    }

    for (const tn of textNodes) {
      const content = tn.textContent || '';
      if (!content) continue;
      if (regex.test(content)) {
        if (!replaceAll) {
          tn.textContent = content.replace(regex, replaceQuery);
          matchesCount = 1;
          break;
        } else {
          const found = content.match(regex);
          matchesCount += found ? found.length : 0;
          tn.textContent = content.replace(regex, replaceQuery);
        }
      }
    }

    if (matchesCount === 0) {
      setFindStatus(`No matches found for "${findQuery}".`);
    } else {
      setFindStatus(
        replaceAll
          ? `Replaced ${matchesCount} occurrence${matchesCount > 1 ? 's' : ''}.`
          : 'Replaced 1 occurrence.'
      );
      emitEditorHtml();
    }
  };

  const handleToggleSourceMode = () => {
    if (!isSourceMode) {
      const currentHtml = editorRef.current
        ? sanitizeRichHtml(editorRef.current.innerHTML)
        : normalizeDescriptionToHtml(value || '');
      setSourceHtml(currentHtml);
      setIsSourceMode(true);
      setOpenPopover(null);
    } else {
      const sanitized = sanitizeRichHtml(sourceHtml);
      setIsSourceMode(false);
      lastEmittedValueRef.current = sanitized;
      onChange(sanitized);
      requestAnimationFrame(() => {
        if (editorRef.current) {
          editorRef.current.innerHTML = sanitized;
        }
      });
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const htmlData = e.clipboardData.getData('text/html');
    const clipboardItems = Array.from(e.clipboardData.items) as DataTransferItem[];
    const imageFile = clipboardItems
      .find((item) => item.type.startsWith('image/'))
      ?.getAsFile();

    if (imageFile) {
      e.preventDefault();
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          insertImageDataUrlOrSrc(reader.result, 'Pasted image', '100%');
        }
      };
      reader.readAsDataURL(imageFile);
      return;
    }

    if (htmlData) {
      e.preventDefault();
      // Clean Word/web HTML safely before inserting
      const cleanHtml = sanitizeRichHtml(htmlData);
      document.execCommand('insertHTML', false, cleanHtml);
      saveSelection();
      emitEditorHtml();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      handleOpenLinkPopover();
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      setOpenPopover((prev) => (prev === 'findReplace' ? null : 'findReplace'));
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      if (e.shiftKey) {
        runExecCommand('outdent');
      } else {
        runExecCommand('indent');
      }
    }
  };

  const toolBtnClass = (active = false) =>
    `inline-flex items-center justify-center h-7 min-w-[28px] px-1.5 rounded transition-colors text-xs cursor-pointer ${
      active
        ? 'bg-[#008060]/15 text-[#008060] font-semibold ring-1 ring-[#008060]/30'
        : 'text-gray-700 hover:bg-gray-200/80'
    }`;

  return (
    <>
      {isFullscreen && (
        <div
          className="fixed inset-0 z-40 bg-black/45 backdrop-blur-[1px]"
          onClick={() => setIsFullscreen(false)}
          aria-hidden="true"
        />
      )}
      <div
        ref={containerRef}
        className={
          isFullscreen
            ? 'fixed inset-3 sm:inset-5 z-50 bg-white rounded-xl border border-gray-300 shadow-2xl flex flex-col overflow-hidden'
            : 'border border-gray-300 rounded-lg overflow-visible focus-within:border-[#008060] focus-within:ring-1 focus-within:ring-[#008060]/20 bg-white relative'
        }
      >
        {isFullscreen && (
          <div className="bg-gray-900 text-white px-4 py-2.5 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <FileTextPlaceholder />
              <span>Description Editor — Fullscreen Mode</span>
            </div>
            <button
              type="button"
              onClick={() => setIsFullscreen(false)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-rose-600 text-white text-xs font-semibold transition-colors cursor-pointer"
              title="Exit Fullscreen (Esc)"
            >
              <X className="w-4 h-4" />
              <span>Exit</span>
            </button>
          </div>
        )}

        {/* Hidden file uploader strictly for inserting images INSIDE the description */}
        <input
          ref={imageUploadInputRef}
          type="file"
          accept="image/*"
          onChange={handleDescriptionImageUpload}
          className="hidden"
        />

      {/* TOOLBAR RIBBON */}
      <div className="bg-gray-50 border-b border-gray-200 rounded-t-lg select-none">
        {/* ROW 1: Primary Typography & Inline Word Formatting */}
        <div className="px-2 py-1.5 flex flex-wrap items-center gap-1 border-b border-gray-200/70">
          {/* Undo / Redo */}
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              runExecCommand('undo');
            }}
            className={toolBtnClass()}
            title="Undo (Ctrl+Z)"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              runExecCommand('redo');
            }}
            className={toolBtnClass()}
            title="Redo (Ctrl+Y)"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <div className="h-4 w-px bg-gray-300 mx-0.5" />

          {/* Custom Non-Blurring Block / Style Selector (Works on Words, Sentences & Paragraphs) */}
          <div className="relative">
            <button
              type="button"
              disabled={isSourceMode}
              onMouseDown={(e) => {
                e.preventDefault();
                saveSelection();
                setOpenPopover((prev) => (prev === 'blockStyle' ? null : 'blockStyle'));
              }}
              className={`inline-flex items-center justify-between gap-2 bg-white px-2.5 py-1 border rounded text-xs font-medium text-gray-800 h-7 min-w-[116px] cursor-pointer transition-colors ${
                openPopover === 'blockStyle'
                  ? 'border-[#008060] ring-1 ring-[#008060]/20'
                  : 'border-gray-300 hover:border-gray-400'
              }`}
              title="Apply Paragraph, Heading 1-4, or Quote to selected word, sentence, or paragraph"
            >
              <span className="truncate">
                {BLOCK_STYLE_OPTIONS.find((opt) => opt.value === blockFormat)?.label || 'Paragraph'}
              </span>
              <ChevronDown className="w-3 h-3 text-gray-500 shrink-0" />
            </button>

            {openPopover === 'blockStyle' && (
              <div className="absolute left-0 top-full mt-1.5 z-40 w-48 bg-white rounded-xl border border-gray-200 shadow-xl py-1">
                <div className="flex items-center justify-between px-3 py-1 border-b border-gray-100">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                    Text Style
                  </span>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setOpenPopover(null);
                    }}
                    className="text-gray-400 hover:text-gray-700"
                    title="Close"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                {BLOCK_STYLE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleBlockChange(opt.value);
                    }}
                    className={`w-full text-left px-3 py-1.5 hover:bg-emerald-50/70 flex items-center justify-between cursor-pointer ${
                      blockFormat === opt.value ? 'bg-emerald-50 text-[#008060]' : ''
                    }`}
                  >
                    <span className={opt.previewClass}>{opt.label}</span>
                    {blockFormat === opt.value && (
                      <span className="text-[10px] font-bold text-[#008060]">✓</span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Custom Non-Blurring Font Family Selector */}
          <div className="relative">
            <button
              type="button"
              disabled={isSourceMode}
              onMouseDown={(e) => {
                e.preventDefault();
                saveSelection();
                setOpenPopover((prev) => (prev === 'fontFamily' ? null : 'fontFamily'));
              }}
              className={`inline-flex items-center justify-between gap-1.5 bg-white px-2.5 py-1 border rounded text-xs text-gray-700 h-7 w-[132px] cursor-pointer transition-colors ${
                openPopover === 'fontFamily'
                  ? 'border-[#008060] ring-1 ring-[#008060]/20'
                  : 'border-gray-300 hover:border-gray-400'
              }`}
              title="Font Family"
            >
              <span className="truncate">
                {FONT_FAMILIES.find((f) => f.value === activeFontFamily)?.label || 'Default Font'}
              </span>
              <ChevronDown className="w-3 h-3 text-gray-500 shrink-0" />
            </button>

            {openPopover === 'fontFamily' && (
              <div className="absolute left-0 top-full mt-1.5 z-40 w-52 bg-white rounded-xl border border-gray-200 shadow-xl py-1 text-xs">
                <div className="flex items-center justify-between px-3 py-1 border-b border-gray-100">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                    Font Family
                  </span>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setOpenPopover(null);
                    }}
                    className="text-gray-400 hover:text-gray-700"
                    title="Close"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                {FONT_FAMILIES.map((f) => (
                  <button
                    key={f.label}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setActiveFontFamily(f.value);
                      applyInlineStyleToSelection('fontFamily', f.value);
                    }}
                    style={f.value ? { fontFamily: f.value } : undefined}
                    className={`w-full text-left px-3 py-1.5 hover:bg-emerald-50/70 flex items-center justify-between cursor-pointer ${
                      activeFontFamily === f.value ? 'bg-emerald-50 text-[#008060] font-semibold' : 'text-gray-800'
                    }`}
                  >
                    <span className="truncate">{f.label}</span>
                    {activeFontFamily === f.value && (
                      <span className="text-[10px] font-bold text-[#008060]">✓</span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Custom Non-Blurring Font Size Selector */}
          <div className="relative">
            <button
              type="button"
              disabled={isSourceMode}
              onMouseDown={(e) => {
                e.preventDefault();
                saveSelection();
                setOpenPopover((prev) => (prev === 'fontSize' ? null : 'fontSize'));
              }}
              className={`inline-flex items-center justify-between gap-1 bg-white px-2 py-1 border rounded text-xs text-gray-700 h-7 min-w-[62px] cursor-pointer transition-colors ${
                openPopover === 'fontSize'
                  ? 'border-[#008060] ring-1 ring-[#008060]/20'
                  : 'border-gray-300 hover:border-gray-400'
              }`}
              title="Font Size"
            >
              <span>{activeFontSize}</span>
              <ChevronDown className="w-3 h-3 text-gray-500 shrink-0" />
            </button>

            {openPopover === 'fontSize' && (
              <div className="absolute left-0 top-full mt-1.5 z-40 w-32 bg-white rounded-xl border border-gray-200 shadow-xl py-1 text-xs">
                <div className="flex items-center justify-between px-3 py-1 border-b border-gray-100">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                    Size
                  </span>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setOpenPopover(null);
                    }}
                    className="text-gray-400 hover:text-gray-700"
                    title="Close"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                {FONT_SIZES.map((size) => (
                  <button
                    key={size}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setActiveFontSize(size);
                      applyInlineStyleToSelection('fontSize', size);
                    }}
                    className={`w-full text-left px-3 py-1 hover:bg-emerald-50/70 flex items-center justify-between cursor-pointer ${
                      activeFontSize === size ? 'bg-emerald-50 text-[#008060] font-semibold' : 'text-gray-800'
                    }`}
                  >
                    <span>{size}</span>
                    {activeFontSize === size && (
                      <span className="text-[10px] font-bold text-[#008060]">✓</span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="h-4 w-px bg-gray-300 mx-0.5" />

          {/* Bold, Italic, Underline, Strikethrough */}
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              runExecCommand('bold');
            }}
            className={toolBtnClass(activeFormats.bold)}
            title="Bold (Ctrl+B)"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              runExecCommand('italic');
            }}
            className={toolBtnClass(activeFormats.italic)}
            title="Italic (Ctrl+I)"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              runExecCommand('underline');
            }}
            className={toolBtnClass(activeFormats.underline)}
            title="Underline (Ctrl+U)"
          >
            <Underline className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              runExecCommand('strikeThrough');
            }}
            className={toolBtnClass(activeFormats.strike)}
            title="Strikethrough"
          >
            <Strikethrough className="w-3.5 h-3.5" />
          </button>

          {/* Subscript / Superscript (Word feature) */}
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              runExecCommand('subscript');
            }}
            className={toolBtnClass(activeFormats.subscript)}
            title="Subscript"
          >
            <Subscript className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              runExecCommand('superscript');
            }}
            className={toolBtnClass(activeFormats.superscript)}
            title="Superscript"
          >
            <Superscript className="w-3.5 h-3.5" />
          </button>

          <div className="h-4 w-px bg-gray-300 mx-0.5" />

          {/* Text Color Picker Popover */}
          <div className="relative">
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                saveSelection();
                setOpenPopover((prev) => (prev === 'textColor' ? null : 'textColor'));
              }}
              className={`${toolBtnClass(openPopover === 'textColor')} gap-0.5 px-2`}
              title="Text Color"
            >
              <span className="flex flex-col items-center leading-none font-bold">
                <span>A</span>
                <span
                  className="w-3.5 h-1 rounded-xs mt-0.5"
                  style={{ backgroundColor: activeTextColor }}
                />
              </span>
              <ChevronDown className="w-2.5 h-2.5 text-gray-500" />
            </button>

            {openPopover === 'textColor' && (
              <div className="absolute left-0 top-full mt-1.5 z-40 w-56 bg-white rounded-xl border border-gray-200 shadow-xl p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-gray-700">Text Color</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleApplyTextColor(null);
                      }}
                      className="text-[11px] text-[#008060] hover:underline font-medium"
                    >
                      Reset
                    </button>
                    <button
                      type="button"
                      onClick={() => setOpenPopover(null)}
                      className="text-gray-400 hover:text-gray-700"
                      title="Close"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-8 gap-1.5">
                  {TEXT_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleApplyTextColor(hex);
                      }}
                      className={`w-5 h-5 rounded border transition-transform hover:scale-110 ${
                        activeTextColor === hex ? 'ring-2 ring-[#008060] border-white' : 'border-gray-200'
                      }`}
                      style={{ backgroundColor: hex }}
                      title={hex}
                    />
                  ))}
                </div>
                <label className="flex items-center justify-between pt-2 border-t border-gray-100 text-[11px] text-gray-600 cursor-pointer">
                  <span>Custom Color</span>
                  <input
                    type="color"
                    value={activeTextColor}
                    onChange={(e) => handleApplyTextColor(e.target.value)}
                    className="w-7 h-5 border border-gray-300 rounded cursor-pointer p-0"
                  />
                </label>
              </div>
            )}
          </div>

          {/* Highlight Color Picker Popover (Word feature) */}
          <div className="relative">
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                saveSelection();
                setOpenPopover((prev) =>
                  prev === 'highlightColor' ? null : 'highlightColor'
                );
              }}
              className={`${toolBtnClass(openPopover === 'highlightColor')} gap-0.5 px-2`}
              title="Text Highlight Color"
            >
              <span className="flex flex-col items-center leading-none">
                <Highlighter className="w-3.5 h-3.5" />
                <span
                  className="w-3.5 h-1 rounded-xs mt-0.5"
                  style={{ backgroundColor: activeHighlightColor }}
                />
              </span>
              <ChevronDown className="w-2.5 h-2.5 text-gray-500" />
            </button>

            {openPopover === 'highlightColor' && (
              <div className="absolute left-0 top-full mt-1.5 z-40 w-52 bg-white rounded-xl border border-gray-200 shadow-xl p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-gray-700">Highlight Color</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleApplyHighlightColor(null);
                      }}
                      className="text-[11px] text-rose-600 hover:underline font-medium"
                    >
                      No Color
                    </button>
                    <button
                      type="button"
                      onClick={() => setOpenPopover(null)}
                      className="text-gray-400 hover:text-gray-700"
                      title="Close"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {HIGHLIGHT_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleApplyHighlightColor(hex);
                      }}
                      className="w-7 h-6 rounded border border-gray-300 transition-transform hover:scale-105"
                      style={{ backgroundColor: hex }}
                      title={hex}
                    />
                  ))}
                </div>
                <label className="flex items-center justify-between pt-2 border-t border-gray-100 text-[11px] text-gray-600 cursor-pointer">
                  <span>Custom Highlight</span>
                  <input
                    type="color"
                    value={activeHighlightColor}
                    onChange={(e) => handleApplyHighlightColor(e.target.value)}
                    className="w-7 h-5 border border-gray-300 rounded cursor-pointer p-0"
                  />
                </label>
              </div>
            )}
          </div>

          {/* Case Transform Aa (Word feature) */}
          <div className="relative">
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                saveSelection();
                setOpenPopover((prev) =>
                  prev === 'caseTransform' ? null : 'caseTransform'
                );
              }}
              className={`${toolBtnClass(openPopover === 'caseTransform')} gap-0.5 px-1.5`}
              title="Change Case"
            >
              <Type className="w-3.5 h-3.5" />
              <ChevronDown className="w-2.5 h-2.5 text-gray-500" />
            </button>

            {openPopover === 'caseTransform' && (
              <div className="absolute left-0 top-full mt-1.5 z-40 w-48 bg-white rounded-xl border border-gray-200 shadow-xl py-1 text-xs">
                <div className="flex items-center justify-between px-3 py-1 border-b border-gray-100">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                    Change Case
                  </span>
                  <button
                    type="button"
                    onClick={() => setOpenPopover(null)}
                    className="text-gray-400 hover:text-gray-700"
                    title="Close"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    applyCaseTransform('upper');
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-gray-100 text-gray-800"
                >
                  UPPERCASE
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    applyCaseTransform('lower');
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-gray-100 text-gray-800"
                >
                  lowercase
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    applyCaseTransform('title');
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-gray-100 text-gray-800"
                >
                  Capitalize Each Word
                </button>
              </div>
            )}
          </div>
        </div>

        {/* ROW 2: Lists, Alignment, Spacing, Media, Tables & Word Tools */}
        <div className="px-2 py-1.5 flex flex-wrap items-center gap-1">
          {/* Bullet List & Numbered List */}
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              runExecCommand('insertUnorderedList');
            }}
            className={toolBtnClass(activeFormats.ul)}
            title="Bullet List"
          >
            <List className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              runExecCommand('insertOrderedList');
            }}
            className={toolBtnClass(activeFormats.ol)}
            title="Numbered List"
          >
            <ListOrdered className="w-3.5 h-3.5" />
          </button>

          {/* Outdent / Indent */}
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              runExecCommand('outdent');
            }}
            className={toolBtnClass()}
            title="Decrease Indent (Shift+Tab)"
          >
            <IndentDecrease className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              runExecCommand('indent');
            }}
            className={toolBtnClass()}
            title="Increase Indent (Tab)"
          >
            <IndentIncrease className="w-3.5 h-3.5" />
          </button>

          <div className="h-4 w-px bg-gray-300 mx-0.5" />

          {/* Alignments */}
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              runExecCommand('justifyLeft');
            }}
            className={toolBtnClass(activeFormats.alignLeft)}
            title="Align Left"
          >
            <AlignLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              runExecCommand('justifyCenter');
            }}
            className={toolBtnClass(activeFormats.alignCenter)}
            title="Align Center"
          >
            <AlignCenter className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              runExecCommand('justifyRight');
            }}
            className={toolBtnClass(activeFormats.alignRight)}
            title="Align Right"
          >
            <AlignRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              runExecCommand('justifyFull');
            }}
            className={toolBtnClass(activeFormats.alignJustify)}
            title="Justify"
          >
            <AlignJustify className="w-3.5 h-3.5" />
          </button>

          {/* Line Spacing Popover (Word feature) */}
          <div className="relative">
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                saveSelection();
                setOpenPopover((prev) =>
                  prev === 'lineSpacing' ? null : 'lineSpacing'
                );
              }}
              className={`${toolBtnClass(openPopover === 'lineSpacing')} px-2 gap-0.5`}
              title="Line Spacing"
            >
              <span className="text-[11px] font-semibold">↕</span>
              <ChevronDown className="w-2.5 h-2.5 text-gray-500" />
            </button>

            {openPopover === 'lineSpacing' && (
              <div className="absolute left-0 top-full mt-1.5 z-40 w-44 bg-white rounded-xl border border-gray-200 shadow-xl py-1 text-xs">
                <div className="flex items-center justify-between px-3 py-1 border-b border-gray-100">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                    Line Spacing
                  </span>
                  <button
                    type="button"
                    onClick={() => setOpenPopover(null)}
                    className="text-gray-400 hover:text-gray-700"
                    title="Close"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                {LINE_SPACINGS.map((ls) => (
                  <button
                    key={ls.value}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      applyLineSpacing(ls.value);
                    }}
                    className="w-full text-left px-3 py-1.5 hover:bg-gray-100 text-gray-800"
                  >
                    {ls.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="h-4 w-px bg-gray-300 mx-0.5" />

          {/* Insert Link Popover */}
          <div className="relative">
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                handleOpenLinkPopover();
              }}
              className={toolBtnClass(activeFormats.inLink || openPopover === 'link')}
              title="Insert / Edit Link (Ctrl+K)"
            >
              <Link2 className="w-3.5 h-3.5" />
            </button>

            {openPopover === 'link' && (
              <form
                onSubmit={handleInsertOrUpdateLink}
                className="absolute left-0 top-full mt-1.5 z-40 w-72 bg-white rounded-xl border border-gray-200 shadow-xl p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-gray-800">Insert / Edit Link</span>
                  <button
                    type="button"
                    onClick={() => setOpenPopover(null)}
                    className="text-gray-400 hover:text-gray-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                    Link Text
                  </label>
                  <input
                    type="text"
                    value={linkText}
                    onChange={(e) => setLinkText(e.target.value)}
                    placeholder="e.g. Order Now / View Details"
                    className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-lg outline-none focus:border-[#008060]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                    URL
                  </label>
                  <input
                    type="text"
                    value={linkUrl}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    placeholder="https://banglaxpress.store/..."
                    autoFocus
                    className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-lg outline-none focus:border-[#008060]"
                  />
                </div>
                <label className="flex items-center gap-2 text-[11px] text-gray-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={linkNewTab}
                    onChange={(e) => setLinkNewTab(e.target.checked)}
                    className="rounded border-gray-300 text-[#008060] focus:ring-[#008060]"
                  />
                  <span>Open in new tab</span>
                </label>
                <div className="flex items-center justify-between pt-1 gap-2">
                  {activeFormats.inLink ? (
                    <button
                      type="button"
                      onClick={handleRemoveLink}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100"
                    >
                      <Unlink className="w-3 h-3" />
                      Remove
                    </button>
                  ) : (
                    <span />
                  )}
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-lg bg-[#008060] hover:bg-[#006e52] text-white text-xs font-semibold"
                  >
                    Apply Link
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Insert Image Popover (inserts right inside Description) */}
          <div className="relative">
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                saveSelection();
                setImageError('');
                setOpenPopover((prev) => (prev === 'image' ? null : 'image'));
              }}
              className={toolBtnClass(openPopover === 'image')}
              title="Insert Image into Description"
            >
              <ImageIcon className="w-3.5 h-3.5" />
            </button>

            {openPopover === 'image' && (
              <div className="absolute left-0 top-full mt-1.5 z-40 w-80 bg-white rounded-xl border border-gray-200 shadow-xl p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-gray-800">
                    Insert Image into Description
                  </span>
                  <button
                    type="button"
                    onClick={() => setOpenPopover(null)}
                    className="text-gray-400 hover:text-gray-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1 bg-gray-100 p-0.5 rounded-lg text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setImageTab('upload')}
                    className={`py-1 rounded-md transition-colors ${
                      imageTab === 'upload'
                        ? 'bg-white text-gray-900 shadow-xs'
                        : 'text-gray-500 hover:text-gray-800'
                    }`}
                  >
                    Upload Device Image
                  </button>
                  <button
                    type="button"
                    onClick={() => setImageTab('url')}
                    className={`py-1 rounded-md transition-colors ${
                      imageTab === 'url'
                        ? 'bg-white text-gray-900 shadow-xs'
                        : 'text-gray-500 hover:text-gray-800'
                    }`}
                  >
                    Image URL
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                      Alt Text
                    </label>
                    <input
                      type="text"
                      value={imageAlt}
                      onChange={(e) => setImageAlt(e.target.value)}
                      placeholder="Image caption"
                      className="w-full px-2 py-1 text-xs border border-gray-300 rounded-lg outline-none focus:border-[#008060]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                      Width
                    </label>
                    <select
                      value={imageWidth}
                      onChange={(e) => setImageWidth(e.target.value)}
                      className="w-full px-2 py-1 text-xs border border-gray-300 rounded-lg outline-none bg-white"
                    >
                      <option value="100%">100% (Full)</option>
                      <option value="75%">75%</option>
                      <option value="50%">50% (Half)</option>
                      <option value="Auto">Auto</option>
                    </select>
                  </div>
                </div>

                {imageTab === 'upload' ? (
                  <button
                    type="button"
                    onClick={() => imageUploadInputRef.current?.click()}
                    className="w-full py-3 border-2 border-dashed border-gray-300 hover:border-[#008060] rounded-lg flex flex-col items-center justify-center gap-1 text-xs text-gray-600 hover:text-[#008060] transition-colors bg-gray-50/70"
                  >
                    <Upload className="w-4 h-4" />
                    <span className="font-semibold">Choose image from device</span>
                    <span className="text-[10px] text-gray-400">PNG, JPG, WEBP supported</span>
                  </button>
                ) : (
                  <form onSubmit={handleInsertImageFromUrl} className="space-y-2">
                    <input
                      type="text"
                      value={imageUrl}
                      onChange={(e) => setImageUrl(e.target.value)}
                      placeholder="https://example.com/product-banner.jpg"
                      className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-lg outline-none focus:border-[#008060]"
                    />
                    <button
                      type="submit"
                      className="w-full py-1.5 rounded-lg bg-[#008060] hover:bg-[#006e52] text-white text-xs font-semibold"
                    >
                      Insert Image
                    </button>
                  </form>
                )}

                {imageError && <p className="text-[11px] text-rose-600">{imageError}</p>}
              </div>
            )}
          </div>

          {/* Insert Table Grid Popover (Word feature) */}
          <div className="relative">
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                saveSelection();
                setOpenPopover((prev) => (prev === 'table' ? null : 'table'));
              }}
              className={toolBtnClass(activeFormats.inTable || openPopover === 'table')}
              title="Insert Table"
            >
              <TableIcon className="w-3.5 h-3.5" />
            </button>

            {openPopover === 'table' && (
              <div className="absolute left-0 top-full mt-1.5 z-40 w-52 bg-white rounded-xl border border-gray-200 shadow-xl p-3 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-gray-800">
                  <span>
                    Insert Table ({tableHover.rows} × {tableHover.cols})
                  </span>
                  <button
                    type="button"
                    onClick={() => setOpenPopover(null)}
                    className="text-gray-400 hover:text-gray-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-6 gap-1">
                  {Array.from({ length: 6 }).map((_, rIdx) =>
                    Array.from({ length: 6 }).map((__, cIdx) => {
                      const active = rIdx < tableHover.rows && cIdx < tableHover.cols;
                      return (
                        <button
                          key={`${rIdx}-${cIdx}`}
                          type="button"
                          onMouseEnter={() =>
                            setTableHover({ rows: rIdx + 1, cols: cIdx + 1 })
                          }
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleInsertTable(rIdx + 1, cIdx + 1);
                          }}
                          className={`w-6 h-5 rounded-xs border transition-colors ${
                            active
                              ? 'bg-[#008060]/25 border-[#008060]'
                              : 'bg-gray-50 border-gray-300'
                          }`}
                          title={`${rIdx + 1} rows × ${cIdx + 1} columns`}
                        />
                      );
                    })
                  )}
                </div>

                <label className="flex items-center gap-2 text-[11px] text-gray-700 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tableHeaderRow}
                    onChange={(e) => setTableHeaderRow(e.target.checked)}
                    className="rounded border-gray-300 text-[#008060] focus:ring-[#008060]"
                  />
                  <span>Include header row</span>
                </label>
              </div>
            )}
          </div>

          {/* Blockquote & Horizontal Divider */}
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              handleBlockChange(blockFormat === 'blockquote' ? 'p' : 'blockquote');
            }}
            className={toolBtnClass(blockFormat === 'blockquote')}
            title="Blockquote"
          >
            <Quote className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              handleInsertHorizontalRule();
            }}
            className={toolBtnClass()}
            title="Insert Horizontal Divider"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>

          {/* Special Symbols / Icons */}
          <div className="relative">
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                saveSelection();
                setOpenPopover((prev) => (prev === 'symbols' ? null : 'symbols'));
              }}
              className={toolBtnClass(openPopover === 'symbols')}
              title="Insert Symbol / Emoji"
            >
              <Smile className="w-3.5 h-3.5" />
            </button>

            {openPopover === 'symbols' && (
              <div className="absolute right-0 top-full mt-1.5 z-40 w-56 bg-white rounded-xl border border-gray-200 shadow-xl p-2.5">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] font-bold text-gray-700">
                    Quick Symbols & Badges
                  </span>
                  <button
                    type="button"
                    onClick={() => setOpenPopover(null)}
                    className="text-gray-400 hover:text-gray-700"
                    title="Close"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-6 gap-1">
                  {QUICK_SYMBOLS.map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleInsertSymbol(sym);
                      }}
                      className="h-7 rounded hover:bg-gray-100 text-sm flex items-center justify-center border border-gray-100"
                    >
                      {sym}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="h-4 w-px bg-gray-300 mx-0.5" />

          {/* Find & Replace (Word feature) */}
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              setFindStatus('');
              setOpenPopover((prev) => (prev === 'findReplace' ? null : 'findReplace'));
            }}
            className={toolBtnClass(openPopover === 'findReplace')}
            title="Find & Replace (Ctrl+F)"
          >
            <Search className="w-3.5 h-3.5" />
          </button>

          {/* Clear Formatting */}
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              handleClearFormatting();
            }}
            className={toolBtnClass()}
            title="Clear Formatting"
          >
            <Eraser className="w-3.5 h-3.5" />
          </button>

          {/* HTML Source View Toggle */}
          <button
            type="button"
            onClick={handleToggleSourceMode}
            className={toolBtnClass(isSourceMode)}
            title={isSourceMode ? 'Switch to Visual Editor' : 'View / Edit HTML Source'}
          >
            <Code2 className="w-3.5 h-3.5" />
          </button>

          {/* Fullscreen Expand / Exit Cross */}
          <button
            type="button"
            onClick={() => setIsFullscreen((prev) => !prev)}
            className={toolBtnClass(isFullscreen)}
            title={isFullscreen ? 'Exit Fullscreen (Esc)' : 'Expand Editor'}
          >
            {isFullscreen ? (
              <X className="w-3.5 h-3.5 text-rose-600" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {/* FIND & REPLACE BAR (WORD STYLE) */}
        {openPopover === 'findReplace' && !isSourceMode && (
          <div className="px-3 py-2 bg-emerald-50/70 border-t border-emerald-200/80 flex flex-wrap items-center gap-2 text-xs">
            <div className="flex items-center gap-1.5 flex-1 min-w-[160px]">
              <Search className="w-3.5 h-3.5 text-gray-500 shrink-0" />
              <input
                type="text"
                value={findQuery}
                onChange={(e) => setFindQuery(e.target.value)}
                placeholder="Find text..."
                className="w-full px-2 py-1 bg-white border border-gray-300 rounded outline-none focus:border-[#008060]"
              />
            </div>
            <div className="flex items-center gap-1.5 flex-1 min-w-[160px]">
              <Replace className="w-3.5 h-3.5 text-gray-500 shrink-0" />
              <input
                type="text"
                value={replaceQuery}
                onChange={(e) => setReplaceQuery(e.target.value)}
                placeholder="Replace with..."
                className="w-full px-2 py-1 bg-white border border-gray-300 rounded outline-none focus:border-[#008060]"
              />
            </div>
            <label className="flex items-center gap-1 text-[11px] text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={matchCase}
                onChange={(e) => setMatchCase(e.target.checked)}
                className="rounded border-gray-300 text-[#008060]"
              />
              <span>Match case</span>
            </label>
            <button
              type="button"
              onClick={() => handleReplaceInEditor(false)}
              className="px-2.5 py-1 bg-white border border-gray-300 hover:bg-gray-100 rounded font-semibold text-gray-800"
            >
              Replace Next
            </button>
            <button
              type="button"
              onClick={() => handleReplaceInEditor(true)}
              className="px-2.5 py-1 bg-[#008060] hover:bg-[#006e52] text-white rounded font-semibold"
            >
              Replace All
            </button>
            <button
              type="button"
              onClick={() => setOpenPopover(null)}
              className="text-gray-500 hover:text-gray-800 p-1"
              title="Close Find & Replace"
            >
              <X className="w-3.5 h-3.5" />
            </button>
            {findStatus && (
              <span className="w-full text-[11px] font-medium text-[#008060]">
                {findStatus}
              </span>
            )}
          </div>
        )}
      </div>

      {/* EDITING SURFACE */}
      {isSourceMode ? (
        <textarea
          value={sourceHtml}
          onChange={(e) => {
            const val = e.target.value;
            setSourceHtml(val);
            const sanitized = sanitizeRichHtml(val);
            lastEmittedValueRef.current = sanitized;
            onChange(sanitized);
          }}
          rows={12}
          className={`w-full p-3.5 font-mono text-xs text-gray-800 bg-slate-50 outline-none resize-y ${
            isFullscreen ? 'flex-1' : 'min-h-[240px]'
          }`}
          placeholder="<p>Enter HTML source...</p>"
        />
      ) : (
        <div className={`relative ${isFullscreen ? 'flex-1 overflow-y-auto' : ''}`}>
          {isEmpty && (
            <div className="pointer-events-none absolute top-3.5 left-3.5 text-xs text-gray-400">
              {placeholder}
            </div>
          )}
          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            onInput={() => {
              saveSelection();
              syncToolbarState();
              emitEditorHtml();
            }}
            onMouseUp={syncToolbarState}
            onKeyUp={syncToolbarState}
            onBlur={saveSelection}
            onPaste={handlePaste}
            onKeyDown={handleKeyDown}
            className={`w-full p-3.5 text-sm leading-relaxed text-gray-800 outline-none overflow-y-auto ${
              isFullscreen ? 'min-h-full' : 'min-h-[240px] max-h-[540px]'
            } [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:my-2 [&_h1]:text-gray-900 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:my-2 [&_h2]:text-gray-900 [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:my-1.5 [&_h3]:text-gray-900 [&_h4]:text-base [&_h4]:font-semibold [&_h4]:my-1.5 [&_p]:my-1.5 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:my-2 [&_li]:my-0.5 [&_a]:text-[#008060] [&_a]:underline [&_blockquote]:border-l-4 [&_blockquote]:border-[#008060] [&_blockquote]:bg-emerald-50/40 [&_blockquote]:pl-3 [&_blockquote]:py-1 [&_blockquote]:italic [&_blockquote]:my-2 [&_hr]:my-3 [&_hr]:border-gray-300 [&_img]:rounded-lg [&_img]:my-2 [&_img]:max-w-full [&_table]:w-full [&_table]:border-collapse [&_table]:my-2 [&_th]:border [&_th]:border-gray-300 [&_th]:bg-gray-100 [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-left [&_th]:font-semibold [&_td]:border [&_td]:border-gray-300 [&_td]:px-2.5 [&_td]:py-1.5`}
          />
        </div>
      )}

      {/* WORD-STYLE FOOTER STATUS BAR */}
      <div className="bg-gray-50 border-t border-gray-200 px-3 py-1.5 rounded-b-lg flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-500">
        <div className="flex items-center gap-3">
          <span>
            <strong className="text-gray-700">{wordCount}</strong> words
          </span>
          <span>
            <strong className="text-gray-700">{charCount}</strong> characters
          </span>
          <span className="hidden sm:inline text-gray-400">
            • {isSourceMode ? 'HTML Source Mode' : 'Visual Rich Editor'}
          </span>
        </div>

        {/* Contextual Table Tools when cursor is inside a table */}
        {activeFormats.inTable && !isSourceMode ? (
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-[#008060]">Table:</span>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                handleTableAction('addRow');
              }}
              className="px-2 py-0.5 bg-white border border-gray-300 rounded hover:bg-gray-100 text-gray-700 font-medium"
            >
              + Row
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                handleTableAction('addCol');
              }}
              className="px-2 py-0.5 bg-white border border-gray-300 rounded hover:bg-gray-100 text-gray-700 font-medium"
            >
              + Column
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                handleTableAction('deleteRow');
              }}
              className="px-2 py-0.5 bg-white border border-gray-300 rounded hover:bg-rose-50 text-rose-600 font-medium"
            >
              Delete Row
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                handleTableAction('deleteTable');
              }}
              className="px-2 py-0.5 bg-white border border-gray-300 rounded hover:bg-rose-50 text-rose-600 font-medium"
            >
              Remove Table
            </button>
          </div>
        ) : (
          <span className="text-[10px] text-gray-400 hidden md:inline">
            Shortcuts: Ctrl+B Bold • Ctrl+I Italic • Ctrl+U Underline • Ctrl+K Link • Ctrl+F Find
          </span>
        )}
      </div>
    </div>
    </>
  );
};

const FileTextPlaceholder: React.FC = () => (
  <span className="inline-flex w-2 h-2 rounded-full bg-emerald-400" />
);
