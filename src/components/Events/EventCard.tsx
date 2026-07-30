import { useState, useMemo } from 'react';
import { Clock, Calendar, Flag, Repeat } from 'lucide-react';
import type { PositionedEvent } from '../../utils/eventPositioning';
import { format, differenceInMilliseconds } from 'date-fns';
import { updateEvent } from '../../services/eventService';
import { useTimelineStore } from '../../stores/timelineStore';
import { useUIStore } from '../../stores/uiStore';
import { getZoomConfig } from '../../utils/zoomLevels';
import type { Tag } from '../../types';

interface EventCardProps {
  event: PositionedEvent;
  centerY: number;
  onClick?: () => void;
  tagMap?: Map<string, Tag>;
}

// Post-it note dimensions
const POST_IT_W = 130;
const POST_IT_H = 110;
const PIN_SIZE = 28;        // location pin icon height on timeline
const STEM_EXTRA = 6;       // gap between pin tip and stem start

export const EventCard = ({ event, centerY, onClick, tagMap }: EventCardProps) => {
  const [hovered, setHovered] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [dragStart, setDragStart] = useState<{ x: number; originalDate: Date } | null>(null);
  const [dragCurrentX, setDragCurrentX] = useState(0);
  // BUG-02 fix: toast state for recurring event drag attempt
  const [showToast, setShowToast] = useState(false);

  const { zoomLevel } = useTimelineStore();
  const { isMobile, isSelectingRegion } = useUIStore();
  const zoomConfig = getZoomConfig(zoomLevel);

  // ISSUE-07 fix: use tagMap from parent instead of individual queries
  const tagList = useMemo(() => (tagMap ? event.tags.map(id => tagMap.get(id)).filter(Boolean) as Tag[] : []), [event.tags, tagMap]);
  const tagColor = tagList[0]?.color || '#0077b6';
  const above = event.stemDir === 1; // 1 = post-it above timeline, -1 = below

  // --- coordinate helpers ---
  // The location pin tip sits on the timeline line
  const pinTipY = centerY;

  // Stem connects pin tip to post-it bottom (or top)
  const stemLen = Math.max(event.stemLen - PIN_SIZE - STEM_EXTRA, 20);
  const stemTopY    = above ? pinTipY - PIN_SIZE - STEM_EXTRA - stemLen : pinTipY + PIN_SIZE + STEM_EXTRA;
  const stemBottomY = above ? pinTipY - PIN_SIZE - STEM_EXTRA          : pinTipY + PIN_SIZE + STEM_EXTRA + stemLen;

  // Post-it position
  const postItX = (dragging && dragStart ? event.x + (dragCurrentX - dragStart.x) : event.x) - POST_IT_W / 2;
  const postItY = above
    ? stemTopY - POST_IT_H
    : stemBottomY;

  // Visual X for pin and stem (accounts for drag)
  const visualX = dragging && dragStart ? event.x + (dragCurrentX - dragStart.x) : event.x;

  // --- drag handlers ---
  const handleDragStart = (e: React.MouseEvent) => {
    if (event.originalEventId) {
      // BUG-02 fix: show toast for recurring event drag attempt
      setShowToast(true);
      setTimeout(() => setShowToast(false), 2000);
      return;
    }
    if (isSelectingRegion) return;
    e.stopPropagation();
    setDragging(true);
    setDragStart({ x: e.clientX, originalDate: event.startDate });
    setDragCurrentX(e.clientX);
  };

  const handleDragMove = (e: React.MouseEvent) => {
    if (!dragging || !dragStart) return;
    setDragCurrentX(e.clientX);
  };

  const handleDragEnd = async (e: React.MouseEvent) => {
    if (!dragging || !dragStart) return;
    const deltaX = e.clientX - dragStart.x;
    // ISSUE-03 fix: skip DB write for accidental micro-drags (< 5px)
    if (Math.abs(deltaX) < 5) {
      setDragging(false);
      setDragStart(null);
      setDragCurrentX(0);
      return;
    }
    const deltaMs = deltaX / zoomConfig.scale;
    const newStartDate = new Date(dragStart.originalDate.getTime() + deltaMs);
    let newEndDate: Date | undefined;
    if (event.endDate) {
      const duration = differenceInMilliseconds(event.endDate, event.startDate);
      newEndDate = new Date(newStartDate.getTime() + duration);
    }
    try {
      await updateEvent(event.id, { startDate: newStartDate, endDate: newEndDate });
    } catch (err) {
      console.error('Failed to update event position:', err);
    }
    setDragging(false);
    setDragStart(null);
    setDragCurrentX(0);
  };

  const handleDragCancel = () => {
    setDragging(false);
    setDragStart(null);
    setDragCurrentX(0);
  };

  const dragOffsetX = dragging && dragStart ? dragCurrentX - dragStart.x : 0;

  const getIcon = () => {
    const s = { width: 11, height: 11, strokeWidth: 2.5 };
    switch (event.type) {
      case 'point':     return <Clock {...s} />;
      case 'duration':  return <Calendar {...s} />;
      case 'milestone': return <Flag {...s} />;
      case 'recurring': return <Repeat {...s} />;
    }
  };

  return (
    <div
      style={{ position: 'absolute', left: 0, top: 0, width: 0, height: 0 }}
      onMouseEnter={() => !dragging && setHovered(true)}
      onMouseLeave={() => !dragging && setHovered(false)}
    >
      {/* ── Duration bar on the timeline ── */}
      {event.barWidth != null && event.barWidth > 0 && (
        <div
          style={{
            position: 'absolute',
            left: `${event.x + dragOffsetX}px`,
            top: `${centerY - 2}px`,
            width: `${event.barWidth}px`,
            height: '4px',
            borderRadius: '2px',
            backgroundColor: tagColor,
            opacity: hovered ? 0.6 : 0.25,
            transition: dragging ? 'none' : 'opacity 0.2s ease',
            zIndex: 5,
            pointerEvents: 'none',
          }}
        />
      )}

      {/* ── Stem: thin line from pin bottom to post-it ── */}
      <div
        style={{
          position: 'absolute',
          left: `${visualX}px`,
          top: `${Math.min(stemTopY, stemBottomY)}px`,
          width: '2px',
          marginLeft: '-1px',
          height: `${stemLen}px`,
          background: `linear-gradient(${above ? '0deg' : '180deg'}, ${tagColor}22, ${tagColor}99)`,
          opacity: hovered ? 1 : 0.55,
          transition: dragging ? 'none' : 'opacity 0.2s ease',
          zIndex: 6,
          pointerEvents: 'none',
        }}
      />

      {/* ── Location Pin SVG on the timeline ── */}
      <div
        onClick={() => { if (!dragging && onClick && !isSelectingRegion) onClick(); }}
        onMouseDown={handleDragStart}
        onMouseMove={handleDragMove}
        onMouseUp={handleDragEnd}
        onMouseLeave={() => { if (dragging) handleDragCancel(); }}
        style={{
          position: 'absolute',
          left: `${visualX - PIN_SIZE / 2}px`,
          top: above ? `${pinTipY - PIN_SIZE}px` : `${pinTipY}px`,
          width: `${PIN_SIZE}px`,
          height: `${PIN_SIZE}px`,
          cursor: isSelectingRegion ? 'crosshair' : (event.originalEventId ? 'not-allowed' : (dragging ? 'grabbing' : 'grab')),
          zIndex: hovered || dragging ? 30 : 12,
          pointerEvents: isSelectingRegion ? 'none' : 'auto',
          transition: dragging ? 'none' : 'filter 0.15s ease, transform 0.15s ease',
          transform: (hovered && !dragging) ? 'scale(1.25)' : dragging ? 'scale(1.1)' : 'scale(1)',
          filter: hovered || dragging
            ? `drop-shadow(0 2px 8px ${tagColor}90)`
            : `drop-shadow(0 1px 3px rgba(0,0,0,0.35))`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transformOrigin: above ? 'bottom center' : 'top center',
        }}
      >
        <svg
          viewBox="0 0 413.099 413.099"
          width={PIN_SIZE}
          height={PIN_SIZE}
          style={{ display: 'block' }}
        >
          {/* Filled pin body */}
          <path
            d="M206.549,0L206.549,0c-82.6,0-149.3,66.7-149.3,149.3c0,28.8,9.2,56.3,22,78.899l97.3,168.399c6.1,11,18.4,16.5,30,16.5c11.601,0,23.3-5.5,30-16.5l97.3-168.299c12.9-22.601,22-49.601,22-78.901C355.849,66.8,289.149,0,206.549,0z"
            fill={tagColor}
          />
          {/* Inner circle cutout */}
          <circle cx="206.549" cy="138.9" r="54.5" fill="rgba(255,255,255,0.85)" />
        </svg>
      </div>

      {/* ── Post-it Note ── */}
      <div
        style={{
          position: 'absolute',
          left: `${postItX + dragOffsetX}px`,
          top: `${postItY}px`,
          width: `${POST_IT_W}px`,
          height: `${POST_IT_H}px`,
          zIndex: hovered || dragging ? 25 : 8,
          pointerEvents: 'none',
          transition: dragging ? 'none' : 'transform 0.18s ease, opacity 0.18s ease, filter 0.18s ease',
          transform: (hovered && !dragging) ? 'rotate(-1.5deg) scale(1.05)' : 'rotate(-2deg) scale(1)',
          opacity: hovered || dragging ? 1 : 0.88,
          filter: hovered || dragging
            ? `drop-shadow(0 6px 18px rgba(0,0,0,0.22))`
            : `drop-shadow(0 2px 6px rgba(0,0,0,0.14))`,
        }}
      >
        {/* Post-it background image */}
        <img
          src="/post-it.png"
          alt=""
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'fill',
            pointerEvents: 'none',
            userSelect: 'none',
          }}
          draggable={false}
        />

        {/* Content on top of post-it */}
        <div
          style={{
            position: 'relative',
            zIndex: 1,
            padding: '10px 10px 8px 10px',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            gap: '4px',
            overflow: 'hidden',
          }}
        >
          {/* Title row with type icon */}
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '5px' }}>
            <span
              style={{
                color: tagColor,
                flexShrink: 0,
                marginTop: '1px',
                display: 'flex',
                alignItems: 'center',
              }}
            >
              {getIcon()}
            </span>
            <span
              style={{
                fontSize: isMobile ? '10px' : '11px',
                fontWeight: 700,
                fontFamily: "'DM Sans', sans-serif",
                color: '#1a1a1a',
                lineHeight: 1.3,
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
                letterSpacing: '-0.01em',
              }}
            >
              {event.title}
            </span>
          </div>

          {/* Date */}
          <div
            style={{
              fontSize: '9px',
              fontFamily: "'JetBrains Mono', monospace",
              color: '#555',
              fontWeight: 500,
              letterSpacing: '0.01em',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {event.type === 'duration' && event.endDate
              ? `${format(event.startDate, 'MMM d')} – ${format(event.endDate, 'MMM d, yy')}`
              : format(event.startDate, 'MMM d, yyyy')}
          </div>

          {/* Description (truncated) */}
          {event.description && (
            <div
              style={{
                fontSize: '9.5px',
                fontFamily: "'DM Sans', sans-serif",
                color: '#444',
                lineHeight: 1.45,
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
              }}
            >
              {event.description}
            </div>
          )}

          {/* Tags row */}
          {tagList && tagList.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '3px', marginTop: 'auto' }}>
              {tagList.slice(0, 2).map((tag) => (
                <span
                  key={tag.id}
                  style={{
                    fontSize: '8px',
                    fontWeight: 600,
                    padding: '1px 5px',
                    borderRadius: '99px',
                    backgroundColor: `${tag.color}22`,
                    color: tag.color,
                    border: `1px solid ${tag.color}40`,
                    letterSpacing: '0.04em',
                    textTransform: 'uppercase',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {tag.name}
                </span>
              ))}
            </div>
          )}

          {/* Recurring badge */}
          {event.originalEventId && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                fontSize: '8px',
                color: '#888',
                marginTop: 'auto',
              }}
            >
              <Repeat style={{ width: 9, height: 9 }} />
              Recurring
            </div>
          )}
        </div>
      </div>

      {/* ── Dragging date indicator ── */}
      {dragging && (
        <div
          style={{
            position: 'absolute',
            left: `${visualX}px`,
            top: above ? `${pinTipY + 20}px` : `${pinTipY - 36}px`,
            transform: 'translateX(-50%)',
            zIndex: 40,
            pointerEvents: 'none',
            padding: '4px 10px',
            borderRadius: '4px',
            background: 'rgba(0, 119, 182, 0.12)',
            border: '1px solid rgba(0, 119, 182, 0.35)',
            fontSize: '10px',
            fontWeight: 600,
            fontFamily: "'JetBrains Mono', monospace",
            color: '#0077b6',
            whiteSpace: 'nowrap',
            backdropFilter: 'blur(4px)',
          }}
        >
          {format(new Date(event.startDate.getTime() + dragOffsetX / zoomConfig.scale), 'MMM d, yyyy')}
        </div>
      )}
      
      {/* BUG-02 fix: Toast for recurring event drag attempt */}
      {showToast && (
        <div
          style={{
            position: 'absolute',
            left: `${visualX}px`,
            top: above ? `${pinTipY - 50}px` : `${pinTipY + 50}px`,
            transform: 'translateX(-50%)',
            zIndex: 50,
            pointerEvents: 'none',
            padding: '6px 12px',
            borderRadius: '6px',
            background: 'rgba(239, 68, 68, 0.9)',
            color: '#fff',
            fontSize: '10px',
            fontWeight: 600,
            fontFamily: "'DM Sans', sans-serif",
            whiteSpace: 'nowrap',
            boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
            animation: 'fade-in 0.2s ease-out',
          }}
        >
          Edit the parent event to change dates
        </div>
      )}
    </div>
  );
};
