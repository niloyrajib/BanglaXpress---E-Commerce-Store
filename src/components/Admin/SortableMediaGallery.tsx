import React, { useState } from 'react';
import {
  DndContext,
  DragEndEvent,
  DragOverEvent,
  DragOverlay,
  DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Eye, FolderOpen, GripVertical, Plus, Star, Trash2, X } from 'lucide-react';
import { ProductMediaItem } from '../../types';
import {
  PRODUCT_PLACEHOLDER_SVG,
  handleImgErrorWithFallbacks,
  isPlaceholderImageUrl,
  normalizeStoreImageUrl
} from '../../utils/imageFallback';

export function createMediaItemId(prefix = 'media'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function recalculateMediaPositions(items: ProductMediaItem[]): ProductMediaItem[] {
  return items.map((item, idx) => ({
    ...item,
    position: idx,
    isCover: idx === 0
  }));
}

export function normalizeMediaItems(
  images: string[] = [],
  existingMediaItems?: ProductMediaItem[],
  sourceFallback: 'upload' | 'url' | 'legacy' = 'legacy'
): ProductMediaItem[] {
  const cleanImages = (images || []).filter(
    (url) => typeof url === 'string' && url.trim() !== '' && !isPlaceholderImageUrl(url)
  );

  if (Array.isArray(existingMediaItems) && existingMediaItems.length > 0) {
    const sorted = [...existingMediaItems]
      .filter(
        (item) =>
          item &&
          typeof item.url === 'string' &&
          item.url.trim() !== '' &&
          !isPlaceholderImageUrl(item.url)
      )
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));

    const dedupedSorted: ProductMediaItem[] = [];
    const seenSorted = new Set<string>();
    for (const item of sorted) {
      const norm = normalizeStoreImageUrl(item.url);
      if (!norm || seenSorted.has(norm)) continue;
      seenSorted.add(norm);
      dedupedSorted.push({
        id: item.id || createMediaItemId('media'),
        ...(item.mediaAssetId ? { mediaAssetId: item.mediaAssetId } : {}),
        url: item.url,
        position: 0,
        source: item.source || sourceFallback
      });
    }
    return recalculateMediaPositions(dedupedSorted);
  }

  const dedupedUrls: ProductMediaItem[] = [];
  const seenUrls = new Set<string>();
  for (const url of cleanImages) {
    const norm = normalizeStoreImageUrl(url);
    if (!norm || seenUrls.has(norm)) continue;
    seenUrls.add(norm);
    dedupedUrls.push({
      id: createMediaItemId('media'),
      url,
      position: 0,
      source: url.startsWith('data:') ? 'upload' : sourceFallback
    });
  }
  return recalculateMediaPositions(dedupedUrls);
}

interface SortableMediaTileProps {
  item: ProductMediaItem;
  index: number;
  isDropTarget: boolean;
  onSetCover: (id: string) => void;
  onDelete: (id: string) => void;
  onPreview: (item: ProductMediaItem) => void;
  compact?: boolean;
}

const SortableMediaTile: React.FC<SortableMediaTileProps> = ({
  item,
  index,
  isDropTarget,
  onSetCover,
  onDelete,
  onPreview,
  compact = false
}) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging
  } = useSortable({ id: item.id });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition: transition || 'transform 180ms cubic-bezier(0.2, 0, 0, 1)',
    zIndex: isDragging ? 30 : 'auto'
  };

  const isCover = index === 0;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      data-media-id={item.id}
      data-media-position={index}
      className={`group relative rounded-lg overflow-hidden border aspect-square bg-gray-50 shadow-xs select-none touch-none transition-all duration-150 ${
        isDragging
          ? 'opacity-45 border-2 border-dashed border-[#008060] bg-emerald-50/70 scale-[0.98]'
          : isDropTarget
          ? 'ring-2 ring-[#008060] border-[#008060] shadow-md'
          : isCover
          ? 'ring-2 ring-[#008060] border-[#008060]'
          : 'border-gray-200 hover:border-gray-300 cursor-grab active:cursor-grabbing'
      }`}
    >
      <img
        src={normalizeStoreImageUrl(item.url) || PRODUCT_PLACEHOLDER_SVG}
        alt={`Product media ${index + 1}`}
        referrerPolicy="no-referrer"
        onError={(e) => handleImgErrorWithFallbacks(e, [item.url], PRODUCT_PLACEHOLDER_SVG)}
        draggable={false}
        className={`w-full h-full object-cover pointer-events-none transition-opacity duration-150 ${
          isDragging ? 'opacity-30' : 'opacity-100'
        }`}
      />

      {/* Drop Placeholder Overlay while dragged */}
      {isDragging && (
        <div className="absolute inset-0 flex flex-col items-center justify-center border-2 border-dashed border-[#008060] bg-emerald-50/60 rounded-lg pointer-events-none">
          <span className="text-[10px] font-bold text-[#008060] uppercase tracking-wider bg-white/90 px-2 py-0.5 rounded shadow-2xs">
            Drop here
          </span>
        </div>
      )}

      {/* Green COVER badge on first image */}
      {isCover && !isDragging && (
        <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded text-[9px] font-extrabold tracking-wider uppercase bg-[#008060] text-white shadow-xs pointer-events-none z-10">
          COVER
        </span>
      )}

      {/* Position indicator pill (subtle, visible on hover or non-cover) */}
      {!isCover && !isDragging && (
        <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded text-[9px] font-semibold bg-black/55 text-white/95 backdrop-blur-2xs pointer-events-none opacity-80 group-hover:opacity-100 transition-opacity">
          #{index + 1}
        </span>
      )}

      {/* Small Drag Handle on each image */}
      {!isDragging && (
        <div
          className="absolute top-1.5 right-1.5 p-1 rounded bg-white/90 text-gray-600 group-hover:text-[#008060] shadow-xs border border-gray-200/80 cursor-grab active:cursor-grabbing z-10 opacity-85 group-hover:opacity-100 transition-all"
          title="Drag to reorder"
        >
          <GripVertical className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
        </div>
      )}

      {/* Action overlay buttons — strictly isolated from drag events */}
      {!isDragging && (
        <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1.5 z-10">
          {!isCover && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onSetCover(item.id);
              }}
              className="p-1.5 rounded-full bg-white text-gray-700 hover:text-[#008060] hover:bg-emerald-50 shadow-xs cursor-pointer transition-colors"
              title="Set as Cover Image"
              aria-label="Set as Cover Image"
            >
              <Star className="w-3.5 h-3.5 fill-current" />
            </button>
          )}

          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onPreview(item);
            }}
            className="p-1.5 rounded-full bg-white text-gray-700 hover:text-blue-600 hover:bg-blue-50 shadow-xs cursor-pointer transition-colors"
            title="Preview Image"
            aria-label="Preview Image"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onDelete(item.id);
            }}
            className="p-1.5 rounded-full bg-white text-rose-600 hover:bg-rose-50 shadow-xs cursor-pointer transition-colors"
            title="Delete Image"
            aria-label="Delete Image"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};

interface SortableMediaGalleryProps {
  items: ProductMediaItem[];
  onReorder: (nextItems: ProductMediaItem[]) => void;
  onSetCover: (id: string) => void;
  onDelete: (id: string) => void;
  onTriggerUpload?: () => void;
  onOpenLibrary?: () => void;
  compact?: boolean;
}

export const SortableMediaGallery: React.FC<SortableMediaGalleryProps> = ({
  items,
  onReorder,
  onSetCover,
  onDelete,
  onTriggerUpload,
  onOpenLibrary,
  compact = false
}) => {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<ProductMediaItem | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 6
      }
    }),
    useSensor(TouchSensor, {
      activationConstraint: {
        delay: 150,
        tolerance: 5
      }
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates
    })
  );

  const activeIndex = activeId ? items.findIndex((item) => item.id === activeId) : -1;
  const activeItem = activeIndex >= 0 ? items[activeIndex] : null;

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(String(event.active.id));
    setOverId(String(event.active.id));
  };

  const handleDragOver = (event: DragOverEvent) => {
    setOverId(event.over ? String(event.over.id) : null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);
    setOverId(null);

    if (!over || active.id === over.id) return;

    const oldIndex = items.findIndex((item) => item.id === String(active.id));
    const newIndex = items.findIndex((item) => item.id === String(over.id));

    if (oldIndex !== -1 && newIndex !== -1 && oldIndex !== newIndex) {
      const moved = arrayMove<ProductMediaItem>(items, oldIndex, newIndex);
      onReorder(recalculateMediaPositions(moved));
    }
  };

  const handleDragCancel = () => {
    setActiveId(null);
    setOverId(null);
  };

  return (
    <>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <SortableContext
          items={items.map((item) => item.id)}
          strategy={rectSortingStrategy}
        >
          <div
            className={
              compact
                ? 'grid grid-cols-3 sm:grid-cols-5 gap-2.5'
                : 'grid grid-cols-2 sm:grid-cols-4 gap-3'
            }
          >
            {items.map((item, idx) => (
              <SortableMediaTile
                key={item.id}
                item={item}
                index={idx}
                isDropTarget={Boolean(activeId && overId === item.id && activeId !== item.id)}
                onSetCover={onSetCover}
                onDelete={onDelete}
                onPreview={(it) => {
                  if (!activeId) setPreviewItem(it);
                }}
                compact={compact}
              />
            ))}

            {onTriggerUpload && (
              <button
                type="button"
                onClick={onTriggerUpload}
                className="group rounded-lg border-2 border-dashed border-gray-300 hover:border-[#008060] aspect-square flex flex-col items-center justify-center cursor-pointer transition-colors bg-gray-50/50 hover:bg-emerald-50/20"
              >
                <Plus className="w-6 h-6 text-gray-400 group-hover:text-[#008060] transition-colors" />
                <span className="text-[11px] font-semibold text-gray-500 group-hover:text-[#008060] mt-1">
                  Add files
                </span>
              </button>
            )}

            {onOpenLibrary && (
              <button
                type="button"
                onClick={onOpenLibrary}
                className="group rounded-lg border-2 border-dashed border-gray-300 hover:border-slate-700 aspect-square flex flex-col items-center justify-center cursor-pointer transition-colors bg-slate-50/70 hover:bg-slate-100/70 p-2 text-center"
              >
                <FolderOpen className="w-5 h-5 text-slate-500 group-hover:text-slate-900 transition-colors" />
                <span className="text-[11px] font-semibold text-slate-600 group-hover:text-slate-900 mt-1 leading-tight">
                  Media Library
                </span>
              </button>
            )}
          </div>
        </SortableContext>

        <DragOverlay adjustScale={false} dropAnimation={{ duration: 180, easing: 'ease' }}>
          {activeItem ? (
            <div className="relative rounded-lg overflow-hidden aspect-square bg-white ring-2 ring-[#008060] shadow-2xl scale-105 cursor-grabbing">
              <img
                src={normalizeStoreImageUrl(activeItem.url) || PRODUCT_PLACEHOLDER_SVG}
                alt="Dragging product media"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              {activeIndex === 0 && (
                <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded text-[9px] font-extrabold tracking-wider uppercase bg-[#008060] text-white shadow-xs">
                  COVER
                </span>
              )}
              <div className="absolute top-1.5 right-1.5 p-1 rounded bg-[#008060] text-white shadow-xs">
                <GripVertical className="w-3.5 h-3.5" />
              </div>
              <div className="absolute bottom-1.5 inset-x-1.5 text-center">
                <span className="inline-block px-2 py-0.5 rounded bg-black/75 text-white text-[9px] font-bold">
                  Moving #{activeIndex + 1}
                </span>
              </div>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {/* Clean Image Preview Lightbox Modal */}
      {previewItem && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="relative max-w-2xl w-full bg-white rounded-2xl overflow-hidden shadow-2xl border border-gray-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between bg-gray-50">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-gray-800">
                  Image Preview (#{items.findIndex((m) => m.id === previewItem.id) + 1})
                </span>
                {items[0]?.id === previewItem.id && (
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase bg-[#008060] text-white">
                    COVER
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="p-1 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-200/70 transition-colors cursor-pointer"
                aria-label="Close preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-gray-950/5 flex items-center justify-center max-h-[70vh]">
              <img
                src={normalizeStoreImageUrl(previewItem.url) || PRODUCT_PLACEHOLDER_SVG}
                alt="Preview"
                referrerPolicy="no-referrer"
                onError={(e) => handleImgErrorWithFallbacks(e, [previewItem.url], PRODUCT_PLACEHOLDER_SVG)}
                className="max-h-[62vh] max-w-full object-contain rounded-lg shadow-sm"
              />
            </div>
            <div className="px-4 py-2.5 border-t border-gray-100 bg-white flex items-center justify-between gap-2 text-xs">
              <span className="text-gray-400 truncate max-w-md font-mono text-[11px]">
                {previewItem.url.startsWith('data:') ? 'Uploaded local image file' : previewItem.url}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                {items[0]?.id !== previewItem.id && (
                  <button
                    type="button"
                    onClick={() => {
                      onSetCover(previewItem.id);
                      setPreviewItem(null);
                    }}
                    className="px-3 py-1 rounded-lg bg-[#008060] hover:bg-[#006e52] text-white font-semibold text-xs cursor-pointer"
                  >
                    Make Cover Image
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  className="px-3 py-1 rounded-lg border border-gray-300 text-gray-700 font-semibold text-xs hover:bg-gray-50 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
