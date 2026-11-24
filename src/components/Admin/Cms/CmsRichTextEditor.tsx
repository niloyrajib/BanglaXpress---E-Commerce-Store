import React, { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  Bold,
  Calendar,
  Check,
  Code2,
  Eye,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Monitor,
  MousePointerClick,
  Save,
  Send,
  Smartphone,
  Tablet,
  Table as TableIcon,
  Underline,
  Video,
  X
} from 'lucide-react';
import type {
  CmsMediaAsset,
  CmsPageRecord,
  CmsPageStatus,
  CmsPageTemplateId,
  CmsRoleCapabilities
} from '../../../types/cms';
import { toDatetimeLocalValue } from './CmsShared';

interface CmsRichTextEditorProps {
  initialPage: Partial<CmsPageRecord> | null;
  allPages: CmsPageRecord[];
  mediaAssets: CmsMediaAsset[];
  capabilities: CmsRoleCapabilities;
  saving: boolean;
  onCancel: () => void;
  onSave: (payload: {
    id?: string;
    titleEn: string;
    titleBn: string;
    slug: string;
    descriptionEn: string;
    contentEn: string;
    contentBn: string;
    featuredImage: string;
    featuredImageAlt: string;
    category: string;
    status: CmsPageStatus;
    scheduledAt: string | null;
    templateId: CmsPageTemplateId;
    revisionNote: string;
  }) => Promise<void>;
}

type PreviewDevice = 'edit' | 'desktop' | 'tablet' | 'mobile' | 'storefront';

function toEmbedUrl(raw: string): string {
  const url = raw.trim();
  // YouTube watch or share URL
  const ytMatch = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
  if (ytMatch) {
    return `https://www.youtube.com/embed/${ytMatch[1]}`;
  }
  const vimeoMatch = url.match(/vimeo\.com\/(\d+)/);
  if (vimeoMatch) {
    return `https://player.vimeo.com/video/${vimeoMatch[1]}`;
  }
  return url;
}

export const CmsRichTextEditor: React.FC<CmsRichTextEditorProps> = ({
  initialPage,
  allPages,
  mediaAssets,
  capabilities,
  saving,
  onCancel,
  onSave
}) => {
  const isNew = !initialPage?.id;
  const [titleEn, setTitleEn] = useState(initialPage?.titleEn || '');
  const [titleBn, setTitleBn] = useState(initialPage?.titleBn || '');
  const [slug, setSlug] = useState(initialPage?.slug || '');
  const [slugTouched, setSlugTouched] = useState(!isNew);
  const [descriptionEn, setDescriptionEn] = useState(initialPage?.descriptionEn || '');
  const [category, setCategory] = useState(initialPage?.category || 'Company & Policy');
  const [featuredImage, setFeaturedImage] = useState(initialPage?.featuredImage || '');
  const [featuredImageAlt, setFeaturedImageAlt] = useState(initialPage?.featuredImageAlt || '');
  const [contentEn, setContentEn] = useState(
    initialPage?.contentEn || '<h1>New Page Title</h1><p>Start writing your page content here...</p>'
  );
  const [contentBn, setContentBn] = useState(initialPage?.contentBn || '');
  const [status, setStatus] = useState<CmsPageStatus>(initialPage?.status || 'draft');
  const [scheduledLocal, setScheduledLocal] = useState(
    toDatetimeLocalValue(initialPage?.scheduledAt)
  );
  const [revisionNote, setRevisionNote] = useState('');
  const [templateId] = useState<CmsPageTemplateId>(initialPage?.templateId || 'custom_landing');

  const [activeLang, setActiveLang] = useState<'en' | 'bn'>('en');
  const [sourceMode, setSourceMode] = useState(false);
  const [previewMode, setPreviewMode] = useState<PreviewDevice>('edit');
  const [validationError, setValidationError] = useState<string | null>(null);

  // Interactive insert modals
  const [showMediaPicker, setShowMediaPicker] = useState<'content' | 'featured' | null>(null);
  const [imgCaptionInput, setImgCaptionInput] = useState('');
  const [imgAltInput, setImgAltInput] = useState('');

  const [showLinkModal, setShowLinkModal] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkText, setLinkText] = useState('');
  const [linkNewTab, setLinkNewTab] = useState(false);

  const [showTableModal, setShowTableModal] = useState(false);
  const [tableRows, setTableRows] = useState(3);
  const [tableCols, setTableCols] = useState(3);

  const [showCtaModal, setShowCtaModal] = useState(false);
  const [ctaText, setCtaText] = useState('Shop Now');
  const [ctaHref, setCtaHref] = useState('/');
  const [ctaColor, setCtaColor] = useState('#e11d48');

  const [showVideoModal, setShowVideoModal] = useState(false);
  const [videoUrl, setVideoUrl] = useState('');

  const editorRef = useRef<HTMLDivElement | null>(null);

  // Auto-generate slug for new pages when Title changes
  useEffect(() => {
    if (!slugTouched && titleEn.trim()) {
      const cleaned = titleEn
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, '')
        .trim()
        .replace(/\s+/g, '-');
      if (cleaned) setSlug(`/${cleaned}`);
    }
  }, [titleEn, slugTouched]);

  // Synchronize contentEditable DOM when switching between EN/BN or visual/source mode
  useEffect(() => {
    if (!sourceMode && previewMode === 'edit' && editorRef.current) {
      const nextHtml = activeLang === 'en' ? contentEn : contentBn;
      if (editorRef.current.innerHTML !== nextHtml) {
        editorRef.current.innerHTML = nextHtml || '';
      }
    }
  }, [activeLang, sourceMode, previewMode]);

  const currentContent = activeLang === 'en' ? contentEn : contentBn;
  const setCurrentContent = (val: string) => {
    if (activeLang === 'en') setContentEn(val);
    else setContentBn(val);
  };

  const syncFromDom = () => {
    if (editorRef.current) {
      setCurrentContent(editorRef.current.innerHTML);
    }
  };

  const execCmd = (cmd: string, value?: string) => {
    if (sourceMode || previewMode !== 'edit') return;
    editorRef.current?.focus();
    document.execCommand(cmd, false, value);
    syncFromDom();
  };

  const insertHtmlAtCursor = (htmlSnippet: string) => {
    if (sourceMode) {
      setCurrentContent(`${currentContent}\n${htmlSnippet}`);
      return;
    }
    editorRef.current?.focus();
    const ok = document.execCommand('insertHTML', false, htmlSnippet);
    if (!ok && editorRef.current) {
      editorRef.current.innerHTML += htmlSnippet;
    }
    syncFromDom();
  };

  const handleSaveAction = async (overrideStatus?: CmsPageStatus) => {
    setValidationError(null);
    const trimmedTitle = titleEn.trim();
    if (!trimmedTitle) {
      setValidationError('Page Title (English) is required.');
      return;
    }
    const finalStatus = overrideStatus || status;
    if (finalStatus === 'scheduled' && !scheduledLocal) {
      setValidationError('Please select a scheduled publication date and time.');
      return;
    }

    const latestEn =
      !sourceMode && previewMode === 'edit' && activeLang === 'en' && editorRef.current
        ? editorRef.current.innerHTML
        : contentEn;
    const latestBn =
      !sourceMode && previewMode === 'edit' && activeLang === 'bn' && editorRef.current
        ? editorRef.current.innerHTML
        : contentBn;

    await onSave({
      id: initialPage?.id,
      titleEn: trimmedTitle,
      titleBn: titleBn.trim() || trimmedTitle,
      slug: slug.trim() || `/${trimmedTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      descriptionEn: descriptionEn.trim(),
      contentEn: latestEn,
      contentBn: latestBn,
      featuredImage: featuredImage.trim(),
      featuredImageAlt: featuredImageAlt.trim() || trimmedTitle,
      category: category.trim() || 'General',
      status: finalStatus,
      scheduledAt:
        finalStatus === 'scheduled' && scheduledLocal
          ? new Date(scheduledLocal).toISOString()
          : null,
      templateId,
      revisionNote:
        revisionNote.trim() || (isNew ? 'Created initial page' : `Updated (${finalStatus})`)
    });
  };

  const previewHtml = activeLang === 'en' ? contentEn : contentBn || contentEn;
  const previewTitle = activeLang === 'en' ? titleEn : titleBn || titleEn;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      {/* Top Bar */}
      <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Pages
          </button>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              {isNew ? 'Create New CMS Page' : `Editing: ${initialPage?.titleEn}`}
            </h3>
            <p className="text-[11px] text-slate-500">
              Full bilingual HTML/Rich Text editor with live multi-device preview
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSaveAction('draft')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            Save as Draft
          </button>

          {capabilities.canPublishPages && (
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveAction('published')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer shadow-xs disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save & Publish'}
            </button>
          )}

          {!capabilities.canPublishPages && (
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveAction()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer shadow-xs disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          )}
        </div>
      </div>

      {validationError && (
        <div className="mx-5 mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-center justify-between">
          <span>{validationError}</span>
          <button
            type="button"
            onClick={() => setValidationError(null)}
            className="text-rose-500 hover:text-rose-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Page Metadata Grid */}
      <div className="p-5 border-b border-slate-200 grid grid-cols-1 lg:grid-cols-12 gap-4 bg-white">
        <div className="lg:col-span-4">
          <label className="block text-[11px] font-bold text-slate-700 mb-1">
            Page Title (English) *
          </label>
          <input
            type="text"
            value={titleEn}
            onChange={(e) => setTitleEn(e.target.value)}
            placeholder="e.g. Warranty Claim Policy"
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:border-slate-900 outline-none"
          />
        </div>

        <div className="lg:col-span-4">
          <label className="block text-[11px] font-bold text-slate-700 mb-1">
            Bengali Title (বাংলা শিরোনাম)
          </label>
          <input
            type="text"
            value={titleBn}
            onChange={(e) => setTitleBn(e.target.value)}
            placeholder="যেমন: ওয়ারেন্টি নীতিমালা"
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:border-slate-900 outline-none"
          />
        </div>

        <div className="lg:col-span-4">
          <label className="block text-[11px] font-bold text-slate-700 mb-1">
            URL Slug (https://banglaxpress.store...)
          </label>
          <input
            type="text"
            value={slug}
            onChange={(e) => {
              setSlugTouched(true);
              setSlug(e.target.value);
            }}
            placeholder="/warranty-policy"
            className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-300 focus:border-slate-900 outline-none"
          />
        </div>

        <div className="lg:col-span-5">
          <label className="block text-[11px] font-bold text-slate-700 mb-1">
            Short Description / Summary
          </label>
          <input
            type="text"
            value={descriptionEn}
            onChange={(e) => setDescriptionEn(e.target.value)}
            placeholder="Brief page summary shown in admin lists & page intro..."
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:border-slate-900 outline-none"
          />
        </div>

        <div className="lg:col-span-3">
          <label className="block text-[11px] font-bold text-slate-700 mb-1">Page Category</label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white focus:border-slate-900 outline-none"
          >
            <option value="Company & Policy">Company & Policy</option>
            <option value="Store Policies">Store Policies</option>
            <option value="Shipping & Delivery">Shipping & Delivery</option>
            <option value="Customer Support">Customer Support</option>
            <option value="Campaign & Landing">Campaign & Landing</option>
            <option value="Help Center">Help Center</option>
          </select>
        </div>

        <div className="lg:col-span-2">
          <label className="block text-[11px] font-bold text-slate-700 mb-1">Status</label>
          <select
            value={status}
            disabled={!capabilities.canPublishPages && status !== 'draft'}
            onChange={(e) => setStatus(e.target.value as CmsPageStatus)}
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white focus:border-slate-900 outline-none disabled:bg-slate-100"
          >
            <option value="draft">Draft</option>
            {capabilities.canPublishPages && (
              <>
                <option value="published">Published</option>
                <option value="scheduled">Scheduled</option>
                <option value="unpublished">Unpublished</option>
                <option value="archived">Archived</option>
              </>
            )}
          </select>
        </div>

        <div className="lg:col-span-2">
          <label className="block text-[11px] font-bold text-slate-700 mb-1">
            {status === 'scheduled' ? 'Publish At *' : 'Revision Note'}
          </label>
          {status === 'scheduled' ? (
            <input
              type="datetime-local"
              value={scheduledLocal}
              onChange={(e) => setScheduledLocal(e.target.value)}
              className="w-full px-2.5 py-2 text-xs rounded-xl border border-sky-400 bg-sky-50/30 outline-none"
            />
          ) : (
            <input
              type="text"
              value={revisionNote}
              onChange={(e) => setRevisionNote(e.target.value)}
              placeholder="e.g. Updated courier rate"
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 outline-none"
            />
          )}
        </div>

        {/* Featured Image Row */}
        <div className="lg:col-span-7 flex flex-col sm:flex-row gap-3 items-start sm:items-end">
          <div className="flex-1 w-full">
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Featured Image URL
            </label>
            <input
              type="text"
              value={featuredImage}
              onChange={(e) => setFeaturedImage(e.target.value)}
              placeholder="https://... or /cms-media/..."
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setShowMediaPicker('featured')}
            className="px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer shrink-0"
          >
            Pick from Media Library
          </button>
        </div>

        <div className="lg:col-span-5">
          <label className="block text-[11px] font-bold text-slate-700 mb-1">
            Featured Image Alt Text (SEO)
          </label>
          <input
            type="text"
            value={featuredImageAlt}
            onChange={(e) => setFeaturedImageAlt(e.target.value)}
            placeholder="Describe image for screen readers and Google Images"
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 outline-none"
          />
        </div>
      </div>

      {/* Editor Mode Switcher: EN/BN + Visual/HTML + Preview Device Bar */}
      <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        {/* Language Switch */}
        <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-slate-200">
          <button
            type="button"
            onClick={() => {
              syncFromDom();
              setActiveLang('en');
            }}
            className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
              activeLang === 'en'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            🇬🇧 English Content
          </button>
          <button
            type="button"
            onClick={() => {
              syncFromDom();
              setActiveLang('bn');
            }}
            className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
              activeLang === 'bn'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            🇧🇩 বাংলা কন্টেন্ট (Bangla)
          </button>
        </div>

        {/* View / Live Device Preview Tabs */}
        <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 flex-wrap">
          {[
            { id: 'edit', label: 'Editor', icon: Code2 },
            { id: 'desktop', label: 'Desktop', icon: Monitor },
            { id: 'tablet', label: 'Tablet', icon: Tablet },
            { id: 'mobile', label: 'Mobile', icon: Smartphone },
            { id: 'storefront', label: 'Storefront Live', icon: Eye }
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (previewMode === 'edit') syncFromDom();
                  setPreviewMode(tab.id as PreviewDevice);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  previewMode === tab.id
                    ? 'bg-rose-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Rich Text Toolbar (Shown in Edit Mode) */}
      {previewMode === 'edit' && (
        <div className="px-5 py-2 bg-white border-b border-slate-200 flex flex-wrap items-center gap-1">
          <button
            type="button"
            title="Heading 1 (H1)"
            onClick={() => execCmd('formatBlock', '<h1>')}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer text-xs font-bold flex items-center gap-0.5"
          >
            <Heading1 className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Heading 2 (H2)"
            onClick={() => execCmd('formatBlock', '<h2>')}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer text-xs font-bold flex items-center gap-0.5"
          >
            <Heading2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Heading 3 (H3)"
            onClick={() => execCmd('formatBlock', '<h3>')}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer text-xs font-bold flex items-center gap-0.5"
          >
            <Heading3 className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Heading 4 (H4)"
            onClick={() => execCmd('formatBlock', '<h4>')}
            className="px-2 py-1 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer text-[11px] font-bold"
          >
            H4
          </button>
          <button
            type="button"
            title="Paragraph"
            onClick={() => execCmd('formatBlock', '<p>')}
            className="px-2 py-1 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer text-[11px] font-semibold"
          >
            P
          </button>

          <span className="w-px h-5 bg-slate-200 mx-1" />

          <button
            type="button"
            title="Bold"
            onClick={() => execCmd('bold')}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer"
          >
            <Bold className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Italic"
            onClick={() => execCmd('italic')}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer"
          >
            <Italic className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Underline"
            onClick={() => execCmd('underline')}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer"
          >
            <Underline className="w-4 h-4" />
          </button>

          <span className="w-px h-5 bg-slate-200 mx-1" />

          <button
            type="button"
            title="Align Left"
            onClick={() => execCmd('justifyLeft')}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer"
          >
            <AlignLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Align Center"
            onClick={() => execCmd('justifyCenter')}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer"
          >
            <AlignCenter className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Align Right"
            onClick={() => execCmd('justifyRight')}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer"
          >
            <AlignRight className="w-4 h-4" />
          </button>

          <span className="w-px h-5 bg-slate-200 mx-1" />

          <button
            type="button"
            title="Bullet List"
            onClick={() => execCmd('insertUnorderedList')}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer"
          >
            <List className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Numbered List"
            onClick={() => execCmd('insertOrderedList')}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer"
          >
            <ListOrdered className="w-4 h-4" />
          </button>

          <span className="w-px h-5 bg-slate-200 mx-1" />

          <button
            type="button"
            onClick={() => setShowTableModal(true)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-100 text-slate-700 text-[11px] font-semibold cursor-pointer"
          >
            <TableIcon className="w-3.5 h-3.5" />
            Table
          </button>
          <button
            type="button"
            onClick={() => {
              setImgAltInput('');
              setImgCaptionInput('');
              setShowMediaPicker('content');
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-100 text-slate-700 text-[11px] font-semibold cursor-pointer"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            Image
          </button>
          <button
            type="button"
            onClick={() => {
              setLinkUrl('');
              setLinkText('');
              setShowLinkModal(true);
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-100 text-slate-700 text-[11px] font-semibold cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            Link
          </button>
          <button
            type="button"
            onClick={() => setShowCtaModal(true)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-100 text-slate-700 text-[11px] font-semibold cursor-pointer"
          >
            <MousePointerClick className="w-3.5 h-3.5" />
            Button
          </button>
          <button
            type="button"
            onClick={() => {
              setVideoUrl('');
              setShowVideoModal(true);
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-100 text-slate-700 text-[11px] font-semibold cursor-pointer"
          >
            <Video className="w-3.5 h-3.5" />
            Video
          </button>

          <div className="ml-auto">
            <button
              type="button"
              onClick={() => {
                if (!sourceMode) syncFromDom();
                setSourceMode(!sourceMode);
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer border ${
                sourceMode
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              {sourceMode ? 'Visual Editor' : 'HTML Source'}
            </button>
          </div>
        </div>
      )}

      {/* Editor Surface or Multi-Device Live Preview */}
      <div className="p-5 bg-slate-50/70">
        {previewMode === 'edit' ? (
          sourceMode ? (
            <textarea
              value={currentContent}
              onChange={(e) => setCurrentContent(e.target.value)}
              rows={16}
              className="w-full p-4 rounded-xl border border-slate-300 bg-slate-900 text-emerald-300 font-mono text-xs leading-relaxed outline-none"
              placeholder="<h1>Page Heading</h1><p>Write semantic HTML here...</p>"
            />
          ) : (
            <div
              ref={editorRef}
              contentEditable
              suppressContentEditableWarning
              onInput={syncFromDom}
              onBlur={syncFromDom}
              className="min-h-[380px] max-h-[600px] overflow-y-auto p-6 rounded-xl border border-slate-300 bg-white prose prose-slate max-w-none focus:outline-none focus:ring-2 focus:ring-slate-900/15 [&_h1]:text-2xl [&_h1]:font-black [&_h1]:mb-3 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:mt-5 [&_h2]:mb-2 [&_h3]:text-lg [&_h3]:font-bold [&_h3]:mt-4 [&_h3]:mb-2 [&_p]:mb-3 [&_p]:leading-relaxed [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:mb-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:mb-3 [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-100 [&_th]:p-2 [&_td]:border [&_td]:border-slate-300 [&_td]:p-2 [&_a]:text-rose-600 [&_a]:underline"
            />
          )
        ) : (
          <div className="flex justify-center">
            <div
              className={`bg-white border border-slate-300 rounded-2xl shadow-lg overflow-hidden transition-all duration-200 ${
                previewMode === 'mobile'
                  ? 'w-[390px]'
                  : previewMode === 'tablet'
                  ? 'w-[768px]'
                  : 'w-full max-w-5xl'
              }`}
            >
              {/* Simulated Storefront Preview Header */}
              <div className="bg-slate-900 text-white px-5 py-3 flex items-center justify-between text-xs">
                <span className="font-black tracking-tight">BanglaXpress.store</span>
                <span className="text-[11px] font-mono text-slate-300">
                  https://banglaxpress.store{slug || '/preview'}
                </span>
              </div>
              {featuredImage && (
                <div className="w-full aspect-[1672/941] bg-slate-50 overflow-hidden border-b border-slate-100">
                  <img
                    src={featuredImage}
                    alt={featuredImageAlt || previewTitle}
                    className="w-full h-full object-contain object-center"
                  />
                </div>
              )}
              <div className="p-6 sm:p-8">
                <span className="inline-block px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 text-[11px] font-bold mb-2">
                  {category}
                </span>
                <h1 className="text-2xl sm:text-3xl font-black text-slate-900 mb-2">
                  {previewTitle || 'Untitled Page'}
                </h1>
                {descriptionEn && (
                  <p className="text-sm text-slate-500 mb-6 border-b border-slate-100 pb-4">
                    {descriptionEn}
                  </p>
                )}
                <div
                  className="prose prose-slate max-w-none [&_h1]:text-2xl [&_h1]:font-black [&_h2]:text-xl [&_h2]:font-bold [&_h2]:mt-5 [&_p]:mb-3 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-100 [&_th]:p-2 [&_td]:border [&_td]:border-slate-300 [&_td]:p-2 [&_a]:text-rose-600 [&_a]:underline"
                  dangerouslySetInnerHTML={{ __html: previewHtml }}
                />
              </div>
              {previewMode === 'storefront' && (
                <div className="bg-slate-900 text-slate-400 px-6 py-4 text-[11px] flex items-center justify-between border-t border-slate-800">
                  <span>© 2026 BanglaXpress Inc. All Rights Reserved.</span>
                  <span>Preview Mode ({activeLang.toUpperCase()})</span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Media Picker Modal */}
      {showMediaPicker && (
        <div className="fixed inset-0 z-[130] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-2xl w-full max-h-[82vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">
                {showMediaPicker === 'featured'
                  ? 'Select Featured Image'
                  : 'Insert Image from Media Library'}
              </h4>
              <button
                type="button"
                onClick={() => setShowMediaPicker(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {showMediaPicker === 'content' && (
              <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={imgAltInput}
                  onChange={(e) => setImgAltInput(e.target.value)}
                  placeholder="Alt text (for accessibility & SEO)"
                  className="px-3 py-1.5 text-xs rounded-xl border border-slate-300 bg-white outline-none"
                />
                <input
                  type="text"
                  value={imgCaptionInput}
                  onChange={(e) => setImgCaptionInput(e.target.value)}
                  placeholder="Optional caption below image"
                  className="px-3 py-1.5 text-xs rounded-xl border border-slate-300 bg-white outline-none"
                />
              </div>
            )}
            <div className="p-5 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-3">
              {mediaAssets
                .filter((m) => m.mimeType.startsWith('image/'))
                .map((asset) => (
                  <button
                    key={asset.id}
                    type="button"
                    onClick={() => {
                      if (showMediaPicker === 'featured') {
                        setFeaturedImage(asset.url);
                        if (!featuredImageAlt) setFeaturedImageAlt(asset.altText || asset.name);
                      } else {
                        const alt = imgAltInput.trim() || asset.altText || asset.name;
                        const cap = imgCaptionInput.trim();
                        const snippet = cap
                          ? `<figure style="margin:16px 0;"><img src="${asset.url}" alt="${alt}" style="max-width:100%;border-radius:12px;" /><figcaption style="font-size:12px;color:#64748b;margin-top:6px;">${cap}</figcaption></figure>`
                          : `<p><img src="${asset.url}" alt="${alt}" style="max-width:100%;border-radius:12px;" /></p>`;
                        insertHtmlAtCursor(snippet);
                      }
                      setShowMediaPicker(null);
                    }}
                    className="group border border-slate-200 rounded-xl overflow-hidden text-left hover:border-rose-500 transition-colors cursor-pointer bg-slate-50"
                  >
                    <div className="aspect-video bg-slate-200 overflow-hidden">
                      <img
                        src={asset.url}
                        alt={asset.altText || asset.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                    </div>
                    <div className="p-2">
                      <p className="text-[11px] font-bold text-slate-800 truncate">{asset.name}</p>
                      <p className="text-[10px] text-slate-500 truncate">{asset.folder}</p>
                    </div>
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Hyperlink Insert Modal */}
      {showLinkModal && (
        <div className="fixed inset-0 z-[130] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">Insert Hyperlink</h4>
              <button
                type="button"
                onClick={() => setShowLinkModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Quick Pick Internal CMS Page
              </label>
              <select
                value=""
                onChange={(e) => {
                  const chosen = allPages.find((p) => p.slug === e.target.value);
                  if (chosen) {
                    setLinkUrl(chosen.slug);
                    if (!linkText) setLinkText(chosen.titleEn);
                  }
                }}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white outline-none"
              >
                <option value="">— Select existing page —</option>
                {allPages.map((p) => (
                  <option key={p.id} value={p.slug}>
                    {p.titleEn} ({p.slug})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Link Text</label>
              <input
                type="text"
                value={linkText}
                onChange={(e) => setLinkText(e.target.value)}
                placeholder="e.g. Read Return Policy"
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">URL</label>
              <input
                type="text"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="/return-policy or https://..."
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 outline-none font-mono"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={linkNewTab}
                onChange={(e) => setLinkNewTab(e.target.checked)}
              />
              Open link in new tab
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowLinkModal(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!linkUrl.trim()) return;
                  const target = linkNewTab ? ' target="_blank" rel="noopener noreferrer"' : '';
                  const label = linkText.trim() || linkUrl.trim();
                  insertHtmlAtCursor(`<a href="${linkUrl.trim()}"${target}>${label}</a>`);
                  setShowLinkModal(false);
                }}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                Insert Link
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Table Modal */}
      {showTableModal && (
        <div className="fixed inset-0 z-[130] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-xs w-full p-5 space-y-3">
            <h4 className="text-sm font-bold text-slate-900">Insert Table</h4>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Rows</label>
                <input
                  type="number"
                  min={1}
                  max={15}
                  value={tableRows}
                  onChange={(e) => setTableRows(Math.max(1, Number(e.target.value) || 2))}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Columns</label>
                <input
                  type="number"
                  min={1}
                  max={8}
                  value={tableCols}
                  onChange={(e) => setTableCols(Math.max(1, Number(e.target.value) || 2))}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowTableModal(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const headers = Array.from({ length: tableCols })
                    .map((_, c) => `<th>Column ${c + 1}</th>`)
                    .join('');
                  const rows = Array.from({ length: tableRows })
                    .map(
                      () =>
                        `<tr>${Array.from({ length: tableCols })
                          .map(() => '<td>Value</td>')
                          .join('')}</tr>`
                    )
                    .join('');
                  insertHtmlAtCursor(
                    `<table><thead><tr>${headers}</tr></thead><tbody>${rows}</tbody></table><p></p>`
                  );
                  setShowTableModal(false);
                }}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                Insert Table
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CTA Button Modal */}
      {showCtaModal && (
        <div className="fixed inset-0 z-[130] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-sm w-full p-5 space-y-3">
            <h4 className="text-sm font-bold text-slate-900">Insert Call-To-Action Button</h4>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Button Label
              </label>
              <input
                type="text"
                value={ctaText}
                onChange={(e) => setCtaText(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Destination URL
              </label>
              <input
                type="text"
                value={ctaHref}
                onChange={(e) => setCtaHref(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Button Color
              </label>
              <input
                type="color"
                value={ctaColor}
                onChange={(e) => setCtaColor(e.target.value)}
                className="w-16 h-8 rounded border border-slate-300 cursor-pointer"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCtaModal(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  insertHtmlAtCursor(
                    `<p style="margin:16px 0;"><a href="${ctaHref.trim()}" style="display:inline-block;background:${ctaColor};color:#ffffff;font-weight:700;padding:10px 20px;border-radius:10px;text-decoration:none;">${ctaText.trim()}</a></p>`
                  );
                  setShowCtaModal(false);
                }}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                Insert Button
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Video Embed Modal */}
      {showVideoModal && (
        <div className="fixed inset-0 z-[130] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-3">
            <h4 className="text-sm font-bold text-slate-900">Embed YouTube or Vimeo Video</h4>
            <input
              type="text"
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=... or https://vimeo.com/..."
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 outline-none"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowVideoModal(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!videoUrl.trim()) return;
                  const embed = toEmbedUrl(videoUrl);
                  insertHtmlAtCursor(
                    `<div style="margin:16px 0;aspect-ratio:16/9;"><iframe src="${embed}" style="width:100%;height:100%;border-radius:12px;border:0;" allowfullscreen></iframe></div><p></p>`
                  );
                  setShowVideoModal(false);
                }}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                Embed Video
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
