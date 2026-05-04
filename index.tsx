import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Play, Pause, RotateCcw, RotateCw, Trash2, Upload,
  Maximize, Minimize, MousePointer2, Circle, Pen,
  MoveUpRight, Hexagon, GitCommitVertical, Settings2,
  ChevronRight, ChevronLeft, Type, Video, Undo2, Redo2,
  Download, X, AlertTriangle, LogOut, Minus, Layers, Eye, EyeOff,
  SlidersHorizontal, CornerUpRight, Volume2, VolumeX, Flag, User, Flashlight, ZoomIn, Cylinder,
  Activity, Spline, Slash, MoreHorizontal, PaintBucket,
  Tags, FolderPlus, Folder, Film, ListPlus, Filter, Keyboard, Plus, Save, Edit2, Check,
  GripVertical, PlayCircle, StopCircle, Pencil, Trash, PlusCircle, FileUp, FileDown, MessageSquare, Scissors, GripHorizontal,
  SkipBack, SkipForward, ZoomOut, Snowflake, Clock, Timer, LayoutGrid, MoreVertical, Calendar, Disc, Code, Zap,
  ChevronsUp, ChevronsDown
} from 'lucide-react';

// --- Types ---

type ToolType = 'pen' | 'line' | 'arrow' | 'curved-arrow' | 'circle' | 'polygon' | 'connected-circle' | 'masking' | 'player-move' | 'spotlight' | 'lens' | null;

interface Point {
  x: number;
  y: number;
  r?: number;
  timestamp?: number;
}

interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}

interface Particle {
  initialAngle: number;
  speed: number;
}

interface Shape {
  id: string;
  type: ToolType;
  points: Point[];
  color: string;
  strokeWidth: number;
  isClosed?: boolean; 
  isFilled?: boolean; 
  isDashed?: boolean; 
  isFreehand?: boolean; 
  img?: ImageBitmap; 
  bgImg?: ImageBitmap; 
  box?: Rect; 
  timestamp: number; 
  freezeFrameId?: string;
  spotlightConfig?: {
    size: number;
    intensity: number;
    rotation: number;
    particles: Particle[];
  };
  lensConfig?: {
      radius: number;
      zoom: number;
  };
  ringConfig?: {
      tilt: number; 
      isFilled?: boolean;
  };
}

interface FreezeFrame {
    id: string;
    timestamp: number;
    duration: number;
}

interface ColorPreset {
  id: number;
  value: string;
}

interface MaskSettings {
  enabled: boolean;
  sensitivity: number;
  showOverlay: boolean;
}

interface MaskLayerCache {
  foreground: ImageBitmap | null; 
  overlay: ImageBitmap | null;    
  timestamp: number;
  processedAt: number;
}

interface TimelineMarker {
  id: string;
  time: number;
  label: string;
  color: string;
}

interface Tag {
  id: string;
  name: string;
  color: string;
  shortcut: string;
  leadLagEnabled?: boolean;
  preTime?: number;
  postTime?: number;
}

interface TagEvent {
  id: string;
  tagId: string;
  startTime: number;
  endTime: number;
  notes?: string;
}

interface Playlist {
  id: string;
  name: string;
  events: TagEvent[]; 
}

// --- Project Types ---

interface ProjectData {
  shapes: Shape[];
  freezeFrames: FreezeFrame[];
  tags: Tag[];
  tagEvents: TagEvent[];
  playlists: Playlist[];
  markers: TimelineMarker[];
}

interface Project {
  id: string;
  name: string;
  description: string;
  createdAt: number;
  lastModified: number;
  fileName?: string;
  data: ProjectData;
}

// --- Constants ---

const INITIAL_COLORS: ColorPreset[] = [
  { id: 1, value: '#ef4444' },
  { id: 2, value: '#ffff00' },
  { id: 3, value: '#3b82f6' },
  { id: 4, value: '#22c55e' },
  { id: 5, value: '#ffffff' },
  { id: 6, value: '#00eaff' },
  { id: 7, value: '#f97316' },
  { id: 8, value: '#d946ef' },
  { id: 9, value: '#000000' },
];

const DEFAULT_TAGS: Tag[] = [
  { id: '1', name: 'Goal', color: '#22c55e', shortcut: '1', leadLagEnabled: true, preTime: 10, postTime: 10 },
  { id: '2', name: 'Foul', color: '#ef4444', shortcut: '2', leadLagEnabled: false },
  { id: '3', name: 'Shot', color: '#3b82f6', shortcut: '3', leadLagEnabled: false },
  { id: '4', name: 'Corner', color: '#f59e0b', shortcut: '4', leadLagEnabled: false },
  { id: '5', name: 'Pass', color: '#ffffff', shortcut: '5', leadLagEnabled: false },
];

// --- Helper Functions ---

const formatTime = (seconds: number) => {
    if (!isFinite(seconds) || isNaN(seconds)) return "00:00.0";
    const m = Math.floor(Math.abs(seconds) / 60);
    const s = Math.floor(Math.abs(seconds) % 60);
    const ms = Math.floor((Math.abs(seconds) % 1) * 10);
    return `${seconds < 0 ? '-' : ''}${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${ms}`;
};

const getDistance = (p1: Point, p2: Point) => Math.sqrt(Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2));

const getVideoLayout = (canvas: HTMLCanvasElement, video: HTMLVideoElement) => {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const cw = canvas.width;
    const ch = canvas.height;
    if (!vw || !vh) return { x: 0, y: 0, w: cw, h: ch, scale: 1 };

    const videoRatio = vw / vh;
    const canvasRatio = cw / ch;
    
    let drawW, drawH, drawX, drawY, scale;

    if (canvasRatio > videoRatio) {
        drawH = ch;
        drawW = ch * videoRatio;
        drawX = (cw - drawW) / 2;
        drawY = 0;
        scale = drawH / vh;
    } else {
        drawW = cw;
        drawH = cw / videoRatio;
        drawY = (ch - drawH) / 2;
        drawX = 0;
        scale = drawW / vw;
    }

    return { x: drawX, y: drawY, w: drawW, h: drawH, scale };
};

const createParticles = (count: number = 30): Particle[] => {
  const arr: Particle[] = [];
  for (let i = 0; i < count; i++) {
    arr.push({
      initialAngle: Math.random() * Math.PI * 2,
      speed: 0.002 + Math.random() * 0.003
    });
  }
  return arr;
};

const drawArrowHead = (ctx: CanvasRenderingContext2D, from: Point, to: Point, size: number) => {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  ctx.beginPath();
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(to.x - size * Math.cos(angle - Math.PI / 6), to.y - size * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(to.x - size * Math.cos(angle + Math.PI / 6), to.y - size * Math.sin(angle + Math.PI / 6));
  ctx.lineTo(to.x, to.y);
  ctx.fill();
};

const fadeColor = (hex: string, opacity: number) => {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${opacity})`;
};

const adjustBrightness = (hex: string, percent: number) => {
    const r = Math.min(255, Math.max(0, parseInt(hex.slice(1, 3), 16) + percent));
    const g = Math.min(255, Math.max(0, parseInt(hex.slice(3, 5), 16) + percent));
    const b = Math.min(255, Math.max(0, parseInt(hex.slice(5, 7), 16) + percent));
    return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
};

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

const shiftColor = (hex: string, amt: number) => {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const f = (c: number) => clamp(Math.round(c + (amt / 100) * 255), 0, 255);
  return `#${f(r).toString(16).padStart(2, '0')}${f(g).toString(16).padStart(2, '0')}${f(b).toString(16).padStart(2, '0')}`;
};

const rgbToHsl = (r: number, g: number, b: number) => {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0, l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  return [h * 360, s, l];
};

const drawDashedLine = (ctx: CanvasRenderingContext2D, p1: Point, p2: Point, color: string, width: number = 2) => {
  ctx.save();
  ctx.beginPath();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash([width * 2, width * 2]);
  ctx.moveTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.stroke();
  ctx.restore();
};

const drawLabel = (ctx: CanvasRenderingContext2D, p: Point, text: string, scale: number) => {
  ctx.save();
  const fontSize = 11 / scale;
  ctx.font = `500 ${fontSize}px Inter, sans-serif`;
  const metrics = ctx.measureText(text);
  const paddingX = 8 / scale;
  const h = 22 / scale;
  const w = metrics.width + paddingX * 2;
  const x = p.x + (15 / scale);
  const y = p.y + (15 / scale);
  const radius = 4 / scale;
  
  ctx.shadowColor = 'rgba(0,0,0,0.2)';
  ctx.shadowBlur = 4 / scale;
  ctx.fillStyle = 'rgba(20, 20, 20, 0.85)';
  ctx.beginPath();
  if (ctx.roundRect) {
      ctx.roundRect(x, y, w, h, radius);
  } else {
      ctx.rect(x, y, w, h);
  }
  ctx.fill();
  
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.lineWidth = 1 / scale;
  ctx.stroke();
  
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'middle';
  ctx.shadowBlur = 0;
  ctx.fillText(text, x + paddingX, y + h/2 + (1/scale));
  ctx.restore();
};

const getShimmerGradient = (ctx: CanvasRenderingContext2D, p1: Point, p2: Point, color: string, isPreview: boolean) => {
    const grad = ctx.createLinearGradient(p1.x, p1.y, p2.x, p2.y);
    const shimmerSpeed = 0.001; 
    const shimmerOffset = (Date.now() * shimmerSpeed) % 2; 

    if (isPreview) {
        grad.addColorStop(0, fadeColor(color, 0.2));
        grad.addColorStop(0.5, color);
        grad.addColorStop(1, fadeColor(color, 0.2));
    } else {
        const stop1 = Math.max(0, Math.min(1, shimmerOffset - 0.2));
        const stop2 = Math.max(0, Math.min(1, shimmerOffset));
        const stop3 = Math.max(0, Math.min(1, shimmerOffset + 0.2));
        grad.addColorStop(0, fadeColor(color, 0.6));
        if (stop2 > 0 && stop2 < 1) {
             grad.addColorStop(stop1, color);
             grad.addColorStop(stop2, '#ffffff'); 
             grad.addColorStop(stop3, color);
        } else {
             grad.addColorStop(0.5, color);
        }
        grad.addColorStop(1, fadeColor(color, 0.6));
    }
    return grad;
};

const drawFreehandArrow = (ctx: CanvasRenderingContext2D, points: Point[], color: string, thickness: number, isDashed: boolean, timestamp: number, isPreview: boolean) => {
    if (points.length < 2) return;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = thickness;
    const pStart = points[0];
    const pEnd = points[points.length - 1];
    ctx.strokeStyle = getShimmerGradient(ctx, pStart, pEnd, color, isPreview);
    if (isDashed) ctx.setLineDash([thickness * 2, thickness * 1.5]);
    if (!isPreview) { ctx.shadowColor = color; ctx.shadowBlur = 8; }
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length - 2; i++) {
        const xc = (points[i].x + points[i + 1].x) / 2;
        const yc = (points[i].y + points[i + 1].y) / 2;
        ctx.quadraticCurveTo(points[i].x, points[i].y, xc, yc);
    }
    if (points.length > 2) ctx.quadraticCurveTo(points[points.length - 2].x, points[points.length - 2].y, points[points.length - 1].x, points[points.length - 1].y);
    else ctx.lineTo(points[1].x, points[1].y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = color;
    drawArrowHead(ctx, points.length > 2 ? points[points.length-2] : points[0], pEnd, thickness * 3);
    ctx.restore();
};

const drawProArrow = (ctx: CanvasRenderingContext2D, p1: Point, p2: Point, color: string, thickness: number, isDashed: boolean, timestamp: number, isPreview: boolean = false) => {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const angle = Math.atan2(dy, dx);
    const length = Math.sqrt(dx*dx + dy*dy);
    const duration = 500; 
    const age = isPreview ? duration : (Date.now() - timestamp);
    const progress = Math.min(1, age / duration);
    if (length < 1) return;
    const currentLength = length * progress;
    const currentEndX = p1.x + Math.cos(angle) * currentLength;
    const currentEndY = p1.y + Math.sin(angle) * currentLength;
    const headSize = Math.max(thickness * 2.5, 10); 
    const headLength = headSize * 0.85;
    const shortenDist = headLength * Math.cos(Math.PI / 6) * 0.9;
    let lineEndX = currentEndX;
    let lineEndY = currentEndY;
    const hasHead = currentLength > shortenDist || isPreview;
    if (hasHead) {
        lineEndX = currentEndX - Math.cos(angle) * shortenDist;
        lineEndY = currentEndY - Math.sin(angle) * shortenDist;
    }
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = getShimmerGradient(ctx, p1, {x: currentEndX, y: currentEndY}, color, isPreview);
    ctx.lineWidth = thickness;
    if (isDashed) ctx.setLineDash([thickness * 2, thickness * 1.5]);
    if (!isPreview) { ctx.shadowColor = color; ctx.shadowBlur = 12; }
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    if (currentLength > 0) { ctx.lineTo(lineEndX, lineEndY); ctx.stroke(); }
    ctx.shadowBlur = 0;
    ctx.setLineDash([]);
    if (hasHead) {
        const tipX = currentEndX;
        const tipY = currentEndY;
        const barb1x = tipX - headLength * Math.cos(angle - Math.PI / 6);
        const barb1y = tipY - headLength * Math.sin(angle - Math.PI / 6);
        const barb2x = tipX - headLength * Math.cos(angle + Math.PI / 6);
        const barb2y = tipY - headLength * Math.sin(angle + Math.PI / 6);
        ctx.beginPath();
        ctx.moveTo(barb1x, barb1y);
        ctx.lineTo(tipX, tipY);
        ctx.lineTo(barb2x, barb2y);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
        ctx.strokeStyle = adjustBrightness(color, -40); 
        ctx.lineWidth = Math.max(1, thickness * 0.2);
        ctx.stroke();
    }
    ctx.restore();
};

const draw3DRing = (ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string, tiltDegrees: number, strokeWidth: number, timestamp: number, isGhost: boolean = false) => {
  if (radius < 1) return;
  const now = Date.now();
  const timeElapsed = isGhost ? now : (now - timestamp);
  let scaleEnt = 1;
  let alphaEnt = 1;
  if (!isGhost && timeElapsed < 500) {
      const p = timeElapsed / 500;
      if (p < 0.6) scaleEnt = 0.3 + (1.08 - 0.3) * (p / 0.6); 
      else scaleEnt = 1.08 - (0.08) * ((p - 0.6) / 0.4); 
      alphaEnt = Math.min(1, p * 2);
  }
  const tiltRad = (tiltDegrees * Math.PI) / 180;
  const scaleY = Math.max(0.01, Math.cos(tiltRad)); 
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scaleEnt, scaleEnt * scaleY); 
  ctx.globalAlpha = alphaEnt * (isGhost ? 0.7 : 1.0);
  const duration = 2500; 
  const spinAngle = (timeElapsed % duration) / duration * Math.PI * 2;
  const innerRadius = radius * 0.65; 
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.arc(0, 0, innerRadius, Math.PI * 2, 0, true); 
  ctx.closePath();
  ctx.clip();
  try {
      const grad = ctx.createConicGradient(spinAngle, 0, 0);
      grad.addColorStop(0, color);
      grad.addColorStop(0.4, shiftColor(color, -30)); 
      grad.addColorStop(0.7, shiftColor(color, -10)); 
      grad.addColorStop(1, color);
      ctx.fillStyle = grad;
      ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
  } catch(e) {
      ctx.fillStyle = color;
      ctx.fill();
  }
  ctx.lineWidth = strokeWidth;
  ctx.beginPath(); ctx.arc(0, 0, radius, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, innerRadius, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.stroke();
  if (!isGhost) { ctx.shadowBlur = 15; ctx.shadowColor = fadeColor(color, 0.4); }
  ctx.restore();
};

const drawSpotlight = (ctx: CanvasRenderingContext2D, x: number, y: number, size: number, intensity: number, rotation: number, particles: Particle[], timestamp: number, isGhost: boolean = false) => {
    const now = Date.now();
    const alpha = isGhost ? 0.4 : 1.0;
    const beamWidth = size;
    const topY = 0;
    const bottomY = y;
    ctx.save();
    const grad = ctx.createLinearGradient(x, topY, x, bottomY);
    grad.addColorStop(0, `rgba(255,255,255,0)`);
    grad.addColorStop(0.5, `rgba(255,255,255,${intensity * 0.25 * alpha})`);
    grad.addColorStop(1, `rgba(255,255,255,${0.05 * alpha})`);
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.moveTo(x - beamWidth / 4, topY); ctx.lineTo(x + beamWidth / 4, topY); ctx.lineTo(x + beamWidth / 2, bottomY); ctx.lineTo(x - beamWidth / 2, bottomY); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.translate(x, bottomY);
    ctx.scale(1, rotation); 
    const ringRadius = beamWidth / 2;
    const ringGrad = ctx.createRadialGradient(0, 0, ringRadius * 0.3, 0, 0, ringRadius * 1.3);
    ringGrad.addColorStop(0, `rgba(255,255,255,${0.9 * alpha})`);
    ringGrad.addColorStop(0.6, `rgba(255,255,255,${0.3 * alpha})`);
    ringGrad.addColorStop(1, `rgba(255,255,255,0)`);
    ctx.fillStyle = ringGrad;
    ctx.beginPath(); ctx.arc(0, 0, ringRadius * 1.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(255,255,255,${0.2 * intensity * alpha})`; 
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, ringRadius, 0, Math.PI * 2); ctx.stroke();
    if (!isGhost) {
        const timeDelta = now - timestamp;
        for (let i = 0; i < particles.length; i++) {
            const p = particles[i];
            const currentAngle = p.initialAngle + (timeDelta * p.speed);
            const px = Math.cos(currentAngle) * ringRadius;
            const py = Math.sin(currentAngle) * ringRadius; 
            const flicker = 0.5 + 0.5 * Math.sin(timeDelta * 0.005 + i);
            ctx.fillStyle = `rgba(255,255,255,${0.6 * flicker})`;
            ctx.beginPath(); ctx.arc(px, py, 2, 0, Math.PI * 2); ctx.fill();
        }
    }
    ctx.restore();
};

const drawTangentLine = (ctx: CanvasRenderingContext2D, p1: Point, p2: Point, r1: number, r2: number, color: string, strokeWidth: number, progress: number, pulseAge: number = 0) => {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 1e-6) return;
    const ux = dx / dist; const uy = dy / dist;
    const startX = p1.x + ux * (r1 * 0.8); const startY = p1.y + uy * (r1 * 0.8);
    const endX = p2.x - ux * (r2 * 0.8); const endY = p2.y - uy * (r2 * 0.8);
    const lineLen = Math.sqrt(Math.pow(endX - startX, 2) + Math.pow(endY - startY, 2));
    ctx.save();
    ctx.beginPath();
    const grad = ctx.createLinearGradient(startX, startY, endX, endY);
    const cBase = color; const cDark = shiftColor(color, -30);
    grad.addColorStop(0, cBase); grad.addColorStop(0.3, cDark); grad.addColorStop(0.7, cBase); grad.addColorStop(1, cDark);
    ctx.strokeStyle = grad;
    ctx.lineWidth = strokeWidth * 1.5; 
    ctx.lineCap = 'round';
    if (pulseAge > 0) {
        const pulse = Math.sin((pulseAge / 500)); 
        ctx.shadowBlur = 2 + 2 * pulse; ctx.shadowColor = color; ctx.globalAlpha = 0.4 + 0.2 * pulse; 
    } else {
        ctx.shadowBlur = 0; ctx.globalAlpha = 0.9;
    }
    ctx.setLineDash([lineLen]); ctx.lineDashOffset = lineLen * (1 - progress);
    ctx.moveTo(startX, startY); ctx.lineTo(endX, endY); ctx.stroke();
    ctx.beginPath(); ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 1; ctx.moveTo(startX, startY); ctx.lineTo(endX, endY); ctx.stroke();
    ctx.restore();
};

const drawCurvedArrow = (ctx: CanvasRenderingContext2D, p1: Point, p2: Point, color: string, width: number, isDashed: boolean, timestamp: number, renderMode: 'full' | 'shadow' | 'body' = 'full') => {
    const now = Date.now();
    const duration = 600;
    const progress = timestamp > 0 ? Math.min(1, (now - timestamp) / duration) : 1;
    const dx = p2.x - p1.x; const dy = p2.y - p1.y; const dist = Math.sqrt(dx*dx + dy*dy);
    if (dist < 2) return;
    const mx = (p1.x + p2.x) / 2; const my = (p1.y + p2.y) / 2;
    const arcHeight = dist * 0.3; const cpx = mx; const cpy = my - arcHeight; 
    if (renderMode === 'full' || renderMode === 'shadow') {
        ctx.save(); ctx.beginPath(); ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = width; ctx.shadowBlur = 10; ctx.shadowColor = 'rgba(0,0,0,0.3)'; ctx.lineCap = 'round';
        const arcLen = dist * 1.2;
        if (isDashed) ctx.setLineDash([width * 2, width * 1.5]);
        else { ctx.setLineDash([arcLen]); ctx.lineDashOffset = arcLen * (1 - progress); }
        ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
        if (progress > 0.9) { ctx.setLineDash([]); ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.shadowBlur = 5; drawArrowHead(ctx, p1, p2, width * 3); }
        ctx.restore();
    }
    if (renderMode === 'full' || renderMode === 'body') {
        ctx.save();
        ctx.strokeStyle = getShimmerGradient(ctx, p1, p2, color, timestamp === 0);
        ctx.lineWidth = width; ctx.lineCap = 'round';
        if (isDashed) ctx.setLineDash([width * 2, width * 1.5]);
        else { const arcLen = dist * 1.2; ctx.setLineDash([arcLen]); ctx.lineDashOffset = arcLen * (1 - progress); }
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.quadraticCurveTo(cpx, cpy, p2.x, p2.y); ctx.stroke();
        if (progress > 0.8) {
            ctx.setLineDash([]);
            const angle = Math.atan2(p2.y - cpy, p2.x - cpx);
            const headSize = width * 4; const tipX = p2.x; const tipY = p2.y;
            const barb1x = tipX - headSize * Math.cos(angle - Math.PI / 6);
            const barb1y = tipY - headSize * Math.sin(angle - Math.PI / 6);
            const barb2x = tipX - headSize * Math.cos(angle + Math.PI / 6);
            const barb2y = tipY - headSize * Math.sin(angle + Math.PI / 6);
            ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(barb1x, barb1y); ctx.lineTo(tipX, tipY); ctx.lineTo(barb2x, barb2y); ctx.closePath(); ctx.fill();
            ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 1; ctx.stroke();
        }
        ctx.restore();
    }
};

const drawLens = (ctx: CanvasRenderingContext2D, center: Point, radius: number, zoom: number, video: HTMLVideoElement, scale: number, isGhost: boolean = false) => {
    const radiusVideo = radius / scale;
    const sourceW = (radiusVideo * 2) / zoom;
    const sourceH = sourceW;
    const sourceX = center.x - sourceW / 2;
    const sourceY = center.y - sourceH / 2;
    ctx.save();
    if (isGhost) ctx.globalAlpha = 0.8;
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 20 / scale; ctx.shadowOffsetY = 10 / scale;
    ctx.beginPath(); ctx.arc(center.x, center.y, radiusVideo, 0, Math.PI * 2); ctx.clip();
    try { ctx.drawImage(video, sourceX, sourceY, sourceW, sourceH, center.x - radiusVideo, center.y - radiusVideo, radiusVideo * 2, radiusVideo * 2); } catch(e) { ctx.fillStyle = '#000'; ctx.fill(); }
    const grad = ctx.createRadialGradient(center.x - radiusVideo*0.3, center.y - radiusVideo*0.3, radiusVideo*0.2, center.x, center.y, radiusVideo);
    grad.addColorStop(0, 'rgba(255,255,255,0.15)'); grad.addColorStop(1, 'rgba(255,255,255,0.02)');
    ctx.fillStyle = grad; ctx.fill();
    ctx.beginPath(); ctx.arc(center.x, center.y, radiusVideo, 0, Math.PI * 2);
    ctx.shadowColor = 'transparent'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4 / scale; ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,0.2)'; ctx.lineWidth = 1 / scale; ctx.stroke();
    ctx.restore();
    if (isGhost) drawLabel(ctx, { x: center.x, y: center.y + radiusVideo }, `${zoom}x`, scale);
};

// --- Components ---

const EventPlaybar = ({ 
    event, 
    tag, 
    videoDuration, 
    onUpdate, 
    videoRef,
    onClose
}: { 
    event: TagEvent; 
    tag?: Tag; 
    videoDuration: number; 
    onUpdate: (start: number, end: number) => void;
    videoRef: React.RefObject<HTMLVideoElement>;
    onClose: () => void;
}) => {
    const [dragging, setDragging] = useState<'start' | 'end' | null>(null);
    const [tempStart, setTempStart] = useState(event.startTime);
    const [tempEnd, setTempEnd] = useState(event.endTime);
    const [viewWindow, setViewWindow] = useState<{start: number, end: number}>({ start: 0, end: 0 });

    useEffect(() => {
        if (!dragging) {
            setTempStart(event.startTime);
            setTempEnd(event.endTime);
            const padding = 5; 
            const newStart = Math.max(0, event.startTime - padding);
            const newEnd = Math.min(videoDuration, event.endTime + padding);
            setViewWindow({ start: newStart, end: newEnd });
        }
    }, [event.id, event.startTime, event.endTime, videoDuration, dragging]);

    const handleDragStart = (type: 'start' | 'end') => {
        setDragging(type);
    };

    const handleMouseMove = useCallback((e: MouseEvent) => {
        if (!dragging) return;
        const container = document.getElementById('event-trimmer-track');
        if (!container) return;
        const rect = container.getBoundingClientRect();
        const offsetX = e.clientX - rect.left;
        const pct = Math.max(0, Math.min(1, offsetX / rect.width));
        const windowDuration = viewWindow.end - viewWindow.start;
        const newTime = viewWindow.start + (pct * windowDuration);
        
        if (dragging === 'start') {
            const clamped = Math.min(newTime, tempEnd - 0.1); 
            setTempStart(Math.max(0, clamped));
            if (videoRef.current && Math.abs(videoRef.current.currentTime - clamped) > 0.1) {
                videoRef.current.currentTime = clamped;
            }
        } else {
            const clamped = Math.max(newTime, tempStart + 0.1);
            setTempEnd(Math.min(videoDuration, clamped));
            if (videoRef.current && Math.abs(videoRef.current.currentTime - clamped) > 0.1) {
                videoRef.current.currentTime = clamped;
            }
        }
    }, [dragging, viewWindow, tempStart, tempEnd, videoDuration, videoRef]);

    const handleMouseUp = useCallback(() => {
        if (dragging) {
            onUpdate(tempStart, tempEnd);
            setDragging(null);
        }
    }, [dragging, tempStart, tempEnd, onUpdate]);

    useEffect(() => {
        if (dragging) {
            window.addEventListener('mousemove', handleMouseMove);
            window.addEventListener('mouseup', handleMouseUp);
            return () => {
                window.removeEventListener('mousemove', handleMouseMove);
                window.removeEventListener('mouseup', handleMouseUp);
            };
        }
    }, [dragging, handleMouseMove, handleMouseUp]);

    const windowDuration = viewWindow.end - viewWindow.start || 1;
    const startPct = ((tempStart - viewWindow.start) / windowDuration) * 100;
    const durationPct = ((tempEnd - tempStart) / windowDuration) * 100;
    const safeStartPct = Math.max(0, Math.min(100, startPct));
    const safeWidthPct = Math.max(0, Math.min(100 - safeStartPct, durationPct));

    return (
        <motion.div 
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className="absolute bottom-0 left-0 right-0 h-16 bg-[#161616] border-t border-[#333] z-50 flex flex-col"
        >
             <div className="flex justify-between items-center px-4 py-1 bg-[#111] border-b border-[#222]">
                <div className="flex items-center gap-2">
                     <span className="w-2 h-2 rounded-full" style={{backgroundColor: tag?.color}} />
                     <span className="text-xs font-bold text-gray-200">{tag?.name || 'Event'}</span>
                </div>
                <div className="flex items-center gap-4">
                    <div className="flex gap-4 text-[10px] text-gray-400 font-mono">
                        <span>In: {formatTime(tempStart)}</span>
                        <span className="text-white font-bold">Dur: {formatTime(tempEnd - tempStart)}</span>
                        <span>Out: {formatTime(tempEnd)}</span>
                    </div>
                    <div className="w-[1px] h-4 bg-[#333]" />
                    <button onClick={onClose} className="p-1 hover:bg-[#222] rounded text-gray-400 hover:text-white" title="Done"><X className="w-4 h-4" /></button>
                </div>
            </div>

            <div 
                id="event-trimmer-track"
                className="relative flex-1 w-full bg-[#0a0a0a] overflow-hidden cursor-crosshair"
            >
                {/* Visual Grid/Ticks */}
                <div className="absolute inset-0 flex justify-between px-2 opacity-20 pointer-events-none">
                     {[...Array(20)].map((_, i) => <div key={i} className="w-[1px] h-full bg-white/20" />)}
                </div>

                {/* The Event Region */}
                <div 
                    className="absolute top-0 bottom-0 h-full group"
                    style={{ 
                        left: `${safeStartPct}%`, 
                        width: `${safeWidthPct}%`,
                        backgroundColor: fadeColor(tag?.color || '#3b82f6', 0.2),
                        borderLeft: `2px solid ${tag?.color || '#3b82f6'}`,
                        borderRight: `2px solid ${tag?.color || '#3b82f6'}`,
                        backgroundImage: `repeating-linear-gradient(45deg, transparent, transparent 5px, ${fadeColor(tag?.color || '#3b82f6', 0.1)} 5px, ${fadeColor(tag?.color || '#3b82f6', 0.1)} 10px)`
                    }}
                >   
                    {/* Left Handle */}
                    <div 
                        onMouseDown={(e) => { e.stopPropagation(); handleDragStart('start'); }}
                        className="absolute left-0 top-0 bottom-0 w-6 -ml-3 cursor-ew-resize flex items-center justify-center hover:bg-white/10 z-20 group/handle"
                    >
                        <div className="w-1 h-8 bg-white/50 rounded-full shadow-lg group-hover/handle:bg-white transition-colors" />
                    </div>

                    {/* Right Handle */}
                    <div 
                        onMouseDown={(e) => { e.stopPropagation(); handleDragStart('end'); }}
                        className="absolute right-0 top-0 bottom-0 w-6 -mr-3 cursor-ew-resize flex items-center justify-center hover:bg-white/10 z-20 group/handle"
                    >
                        <div className="w-1 h-8 bg-white/50 rounded-full shadow-lg group-hover/handle:bg-white transition-colors" />
                    </div>
                    
                    {/* Center Grip */}
                    <div className="w-full h-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                         <div className="px-2 py-1 bg-black/50 rounded text-[9px] text-white">Adjust Clip</div>
                    </div>
                </div>
            </div>
        </motion.div>
    );
};

// --- App Root Component ---

const App = () => {
  const [view, setView] = useState<'home' | 'workspace'>('home');
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProject, setActiveProject] = useState<Project | null>(null);
  
  // Transient blob store for current session
  const [projectBlobs, setProjectBlobs] = useState<Map<string, string>>(new Map());

  // Editing state for projects
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<{name: string, description: string}>({ name: '', description: '' });

  const createProject = (file: File) => {
      const newId = Date.now().toString();
      const url = URL.createObjectURL(file);
      
      const newProject: Project = {
          id: newId,
          name: file.name.split('.')[0] || 'Untitled Project',
          description: '',
          createdAt: Date.now(),
          lastModified: Date.now(),
          fileName: file.name,
          data: {
              shapes: [],
              freezeFrames: [],
              tags: DEFAULT_TAGS,
              tagEvents: [],
              playlists: [{ id: 'p1', name: 'Highlights', events: [] }, { id: 'p2', name: 'Defense', events: [] }],
              markers: []
          }
      };
      
      setProjects(prev => [newProject, ...prev]);
      setProjectBlobs(prev => new Map(prev).set(newId, url));
      setActiveProject(newProject);
      setView('workspace');
  };

  const deleteProject = (id: string) => {
      if (window.confirm('Are you sure you want to delete this project? This action cannot be undone.')) {
          setProjects(prev => prev.filter(p => p.id !== id));
          setProjectBlobs(prev => {
              const newMap = new Map(prev);
              const url = newMap.get(id);
              if (url && typeof url === 'string') URL.revokeObjectURL(url);
              newMap.delete(id);
              return newMap;
          });
      }
  };

  const startEditingProject = (p: Project) => {
      setEditingProjectId(p.id);
      setEditForm({ name: p.name, description: p.description });
  };

  const saveEditingProject = () => {
      if (editingProjectId) {
          setProjects(prev => prev.map(p => p.id === editingProjectId ? { ...p, name: editForm.name, description: editForm.description, lastModified: Date.now() } : p));
          setEditingProjectId(null);
      }
  };

  const updateProjectData = (id: string, data: ProjectData) => {
      setProjects(prev => prev.map(p => p.id === id ? { ...p, data, lastModified: Date.now() } : p));
      // Also update active project ref to prevent stale state issues on re-render
      setActiveProject(prev => prev && prev.id === id ? { ...prev, data, lastModified: Date.now() } : prev);
  };

  const openProject = (project: Project) => {
      const blobUrl = projectBlobs.get(project.id);
      if (blobUrl) {
          setActiveProject(project);
          setView('workspace');
      } else {
          alert("Video source lost (Session refreshed). Please re-upload to resume project.");
      }
  };

  // --- Home Screen ---
  if (view === 'home') {
      return (
          <div className="w-screen h-screen bg-[#0a0a0a] text-white flex flex-col overflow-hidden">
             <div className="p-8 border-b border-[#222] flex justify-between items-center bg-[#111]">
                 <div className="flex items-center gap-3">
                     <div className="w-10 h-10 bg-gradient-to-br from-blue-600 to-emerald-500 rounded-lg flex items-center justify-center">
                         <Video className="w-6 h-6 text-white" />
                     </div>
                     <h1 className="text-2xl font-bold">Zone 14 <span className="text-gray-500 font-normal text-lg">Projects</span></h1>
                 </div>
                 <label className="bg-blue-600 hover:bg-blue-500 text-white px-6 py-2 rounded-lg font-medium cursor-pointer transition-colors flex items-center gap-2">
                     <PlusCircle className="w-5 h-5" />
                     New Project
                     <input type="file" accept="video/*" className="hidden" onChange={(e) => e.target.files?.[0] && createProject(e.target.files[0])} />
                 </label>
             </div>
             
             <div className="flex-1 overflow-y-auto p-8">
                 {projects.length === 0 ? (
                     <div className="flex flex-col items-center justify-center h-full text-gray-500 space-y-4">
                         <LayoutGrid className="w-16 h-16 opacity-20" />
                         <p className="text-lg">No projects yet. Start by uploading a video.</p>
                     </div>
                 ) : (
                     <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                         {projects.map(project => {
                             const hasSource = projectBlobs.has(project.id);
                             const isEditing = editingProjectId === project.id;
                             return (
                                 <motion.div 
                                    key={project.id}
                                    initial={{ opacity: 0, y: 10 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    className="bg-[#161616] border border-[#333] rounded-xl overflow-hidden hover:border-blue-500/50 transition-colors group"
                                 >
                                     <div className="p-5 space-y-4">
                                         <div className="flex justify-between items-start">
                                             <div className="flex-1 min-w-0">
                                                 {isEditing ? (
                                                     <input 
                                                        className="bg-[#111] border border-[#333] rounded px-2 py-1 text-lg font-bold text-white focus:outline-none focus:border-blue-500 w-full mb-1"
                                                        value={editForm.name}
                                                        onChange={(e) => setEditForm({...editForm, name: e.target.value})}
                                                        placeholder="Project Name"
                                                        autoFocus
                                                     />
                                                 ) : (
                                                     <div className="flex items-center gap-2">
                                                         <h3 className="text-lg font-bold text-white truncate">{project.name}</h3>
                                                         <button onClick={() => startEditingProject(project)} className="text-gray-500 hover:text-white opacity-0 group-hover:opacity-100 transition-opacity"><Pencil className="w-3.5 h-3.5" /></button>
                                                     </div>
                                                 )}
                                                 
                                                 <div className="flex items-center gap-2 mt-1 text-xs text-gray-500">
                                                     <Calendar className="w-3 h-3" />
                                                     {new Date(project.lastModified).toLocaleDateString()}
                                                 </div>
                                             </div>
                                             
                                             {!isEditing && (
                                                 <div className="relative group/menu shrink-0 ml-2">
                                                     <button className="p-2 text-gray-400 hover:text-white rounded hover:bg-[#222]">
                                                         <MoreVertical className="w-4 h-4" />
                                                     </button>
                                                     <div className="absolute right-0 top-full bg-[#222] border border-[#333] rounded shadow-xl py-1 w-32 hidden group-hover/menu:block z-10">
                                                         <button 
                                                            onClick={() => startEditingProject(project)}
                                                            className="w-full text-left px-3 py-2 text-xs text-gray-300 hover:bg-[#333] flex items-center gap-2"
                                                         >
                                                             <Edit2 className="w-3 h-3" /> Edit
                                                         </button>
                                                         <button 
                                                            onClick={() => deleteProject(project.id)}
                                                            className="w-full text-left px-3 py-2 text-xs text-red-400 hover:bg-red-900/20 flex items-center gap-2"
                                                         >
                                                             <Trash2 className="w-3 h-3" /> Delete
                                                         </button>
                                                     </div>
                                                 </div>
                                             )}
                                         </div>
                                         
                                         {isEditing ? (
                                             <textarea 
                                                 className="w-full bg-[#111] border border-[#333] rounded p-2 text-sm text-gray-300 focus:outline-none focus:border-blue-500 resize-none h-20"
                                                 placeholder="Add description..."
                                                 value={editForm.description}
                                                 onChange={(e) => setEditForm({...editForm, description: e.target.value})}
                                             />
                                         ) : (
                                             <p className="text-sm text-gray-400 line-clamp-3 h-20">
                                                 {project.description || "No description"}
                                             </p>
                                         )}

                                         <div className="flex justify-between items-center pt-2">
                                             {isEditing ? (
                                                 <div className="flex gap-2 w-full">
                                                     <button onClick={() => setEditingProjectId(null)} className="flex-1 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded text-sm font-medium">Cancel</button>
                                                     <button onClick={saveEditingProject} className="flex-1 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded text-sm font-medium">Save</button>
                                                 </div>
                                             ) : (
                                                 <>
                                                     <div className="flex gap-2">
                                                         <div className="px-2 py-1 bg-[#222] rounded text-xs text-gray-400 border border-[#333]">
                                                             {project.data.tagEvents.length} Events
                                                         </div>
                                                         <div className="px-2 py-1 bg-[#222] rounded text-xs text-gray-400 border border-[#333]">
                                                             {project.data.shapes.length} Shapes
                                                         </div>
                                                     </div>
                                                     {hasSource ? (
                                                         <button 
                                                            onClick={() => openProject(project)}
                                                            className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-sm font-medium transition-colors"
                                                         >
                                                             Open Project
                                                         </button>
                                                     ) : (
                                                         <label className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg text-sm font-medium transition-colors cursor-pointer">
                                                             Reload Video
                                                             <input 
                                                                type="file" 
                                                                accept="video/*" 
                                                                className="hidden" 
                                                                onChange={(e) => {
                                                                    if (e.target.files?.[0]) {
                                                                        const url = URL.createObjectURL(e.target.files[0]);
                                                                        setProjectBlobs(prev => new Map(prev).set(project.id, url));
                                                                    }
                                                                }}
                                                             />
                                                         </label>
                                                     )}
                                                 </>
                                             )}
                                         </div>
                                     </div>
                                 </motion.div>
                             );
                         })}
                     </div>
                 )}
             </div>
          </div>
      );
  }

  // --- Workspace ---
  const projectBlob = activeProject ? projectBlobs.get(activeProject.id) : null;
  if (!activeProject || !projectBlob) return null;

  return (
    <Workspace 
        videoUrl={projectBlob} 
        project={activeProject}
        onUpdateProject={(data) => updateProjectData(activeProject.id, data)}
        onClose={() => setView('home')} 
    />
  );
};

const Workspace = ({ 
    videoUrl, 
    project, 
    onUpdateProject,
    onClose 
}: { 
    videoUrl: string, 
    project: Project, 
    onUpdateProject: (data: ProjectData) => void,
    onClose: () => void 
}) => {
  // State
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1.0); // Default speed 1x
  const [showCloseConfirm, setShowCloseConfirm] = useState(false);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(true);
  const [timelineZoom, setTimelineZoom] = useState(1);
  const [isTimelineExpanded, setIsTimelineExpanded] = useState(false);
  
  // Freeze Frame State
  const [freezeFrames, setFreezeFrames] = useState<FreezeFrame[]>(project.data.freezeFrames);
  const triggeredFreezeFrames = useRef<Set<string>>(new Set());
  const [activeFreezeFrameId, setActiveFreezeFrameId] = useState<string | null>(null); 
  const [countdownValue, setCountdownValue] = useState(0); 
  const countdownInterval = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);

  // Drawing State
  const [tool, setTool] = useState<ToolType>(null);
  const [colors, setColors] = useState<ColorPreset[]>(INITIAL_COLORS);
  const [activeColorId, setActiveColorId] = useState<number>(6); 
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [shapes, setShapes] = useState<Shape[]>(project.data.shapes);
  const [redoStack, setRedoStack] = useState<Shape[][]>([]);
  
  // Interaction State
  const [isDrawing, setIsDrawing] = useState(false);
  const [activePoints, setActivePoints] = useState<Point[]>([]); 
  const [currentDragStart, setCurrentDragStart] = useState<Point | null>(null); 
  const mousePosRef = useRef<Point | null>(null); 

  // Arrow Settings
  const [arrowSettings, setArrowSettings] = useState({
      isDashed: false,
      isFreehand: false
  });

  // Player Dragger State
  const [playerMoveState, setPlayerMoveState] = useState<'idle' | 'selecting' | 'moving'>('idle');
  const [playerSelectionRect, setPlayerSelectionRect] = useState<Rect | null>(null); 
  const [capturedSprite, setCapturedSprite] = useState<{ sprite: ImageBitmap, patch: ImageBitmap, box: Rect } | null>(null);
  
  // Spotlight State
  const [spotlightSettings, setSpotlightSettings] = useState({
    size: 45, intensity: 0.75, rotation: 0.45 
  });

  // Lens State
  const [lensSettings, setLensSettings] = useState({ size: 75, zoom: 2.0 });
  const [ringSettings, setRingSettings] = useState({ tilt: 65, isFilled: false });

  // Masking State
  const [maskSettings, setMaskSettings] = useState<MaskSettings>({ enabled: false, sensitivity: 40, showOverlay: true });
  const [maskCache, setMaskCache] = useState<MaskLayerCache>({ foreground: null, overlay: null, timestamp: -1, processedAt: 0 });
  const [isProcessingMask, setIsProcessingMask] = useState(false);

  // Markers State
  const [markers, setMarkers] = useState<TimelineMarker[]>(project.data.markers);
  const [markerModal, setMarkerModal] = useState<{ isOpen: boolean; x: number; y: number; mode: 'create' | 'edit'; markerId?: string; time?: number; tempLabel: string; tempColor: string; } | null>(null);

  // --- Tagging & Playlist State ---
  const [tags, setTags] = useState<Tag[]>(project.data.tags);
  const [tagEvents, setTagEvents] = useState<TagEvent[]>(project.data.tagEvents);
  const [isTaggingMode, setIsTaggingMode] = useState(false);
  const [activeRecording, setActiveRecording] = useState<{ tagId: string, startTime: number } | null>(null);
  const [playlists, setPlaylists] = useState<Playlist[]>(project.data.playlists);
  const [activePlaylistId, setActivePlaylistId] = useState<string>('p1');
  const [filterTagId, setFilterTagId] = useState<string | null>(null);
  const [tagSettingsOpen, setTagSettingsOpen] = useState(false);
  const [selectedEventIds, setSelectedEventIds] = useState<Set<string>>(new Set());
  const [editingTagId, setEditingTagId] = useState<string | null>(null);
  const [tempTag, setTempTag] = useState<Partial<Tag>>({});

  // Playlist Management State
  const [playlistModal, setPlaylistModal] = useState<{ isOpen: boolean; mode: 'create' | 'edit'; playlistId?: string; tempName: string } | null>(null);
  const [playlistDeleteId, setPlaylistDeleteId] = useState<string | null>(null);
  const [autoplay, setAutoplay] = useState<{ active: boolean; playlistId: string | null; eventIndex: number }>({ active: false, playlistId: null, eventIndex: -1 });
  const [draggingEventIndex, setDraggingEventIndex] = useState<number | null>(null);

  // Sidebar Resizing State
  const [sidebarWidth, setSidebarWidth] = useState(300);
  const [eventSectionHeight, setEventSectionHeight] = useState(40);
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);
  const [isResizingSection, setIsResizingSection] = useState(false);

  // Timeline Editing State
  const [contextMenu, setContextMenu] = useState<{ x: number, y: number, eventId: string } | null>(null);
  const [editEventModal, setEditEventModal] = useState<{ isOpen: boolean, eventId: string, startTime: number, endTime: number, notes: string } | null>(null);
  const [deleteConfirmation, setDeleteConfirmation] = useState<string | null>(null);

  // Refs
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const timelineContainerRef = useRef<HTMLDivElement>(null); 
  const offscreenCanvasRef = useRef<OffscreenCanvas | null>(null);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Computed
  const currentColor = colors.find(c => c.id === activeColorId)?.value || '#00eaff';

  // --- Data Sync ---
  // Debounced update to parent
  useEffect(() => {
    const timeout = setTimeout(() => {
        onUpdateProject({
            shapes, freezeFrames, tags, tagEvents, playlists, markers
        });
    }, 1000);
    return () => clearTimeout(timeout);
  }, [shapes, freezeFrames, tags, tagEvents, playlists, markers]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = playbackRate;
  }, [playbackRate]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.volume = volume;
      videoRef.current.muted = isMuted;
    }
  }, [volume, isMuted]);

  useEffect(() => {
      if (isTimelineExpanded) {
          setTimelineZoom(5);
      } else {
          setTimelineZoom(1);
      }
  }, [isTimelineExpanded]);

  useEffect(() => {
    if (isPlaying) {
      setShapes(prev => prev.filter(s => !!s.freezeFrameId));
      setRedoStack([]);
      setActivePoints([]);
      setIsDrawing(false);
      setCurrentDragStart(null);
      setPlayerMoveState('idle');
      setPlayerSelectionRect(null);
      setCapturedSprite(null);
    }
  }, [isPlaying]);

  useEffect(() => {
    let timer: NodeJS.Timeout | null = null;
    
    if (!activeFreezeFrameId) {
        if (countdownInterval.current) {
            clearInterval(countdownInterval.current);
            countdownInterval.current = null;
        }
        return;
    }

    const ff = freezeFrames.find(f => f.id === activeFreezeFrameId);
    if (!ff) return;

    const startCountdown = () => {
        if (countdownInterval.current) return;
        setCountdownValue(prev => {
            let remaining = prev > 0 ? prev : ff.duration;
            countdownInterval.current = window.setInterval(() => {
                remaining -= 0.1;
                setCountdownValue(remaining);
                if (remaining <= 0) {
                    if (countdownInterval.current) clearInterval(countdownInterval.current);
                    countdownInterval.current = null;
                    if (videoRef.current) {
                        videoRef.current.play();
                        setIsPlaying(true);
                    }
                    setActiveFreezeFrameId(null);
                    setCountdownValue(0);
                }
            }, 100);
            return remaining;
        });
    };

    if (maskSettings.enabled) {
        const isMaskSynced = maskCache.timestamp !== -1 && Math.abs(maskCache.timestamp - ff.timestamp) < 0.15;
        if (maskCache.processedAt > 0 && isMaskSynced) {
            timer = setTimeout(() => {
                startCountdown();
            }, 0);
        }
    } else {
        startCountdown();
    }

    return () => {
        if (timer) clearTimeout(timer);
        // Do NOT clear interval here because we want it to persist across re-renders 
        // that are triggered by maskCache updates, BUT we rely on the 
        // !activeFreezeFrameId branch above to clear it when freeze frame ends.
    };
  }, [activeFreezeFrameId, maskSettings.enabled, maskCache.processedAt, maskCache.timestamp, freezeFrames]);

  // Dynamic Timeline Calculation
  const timelineLanes = useMemo(() => {
      let allEvents = [...tagEvents];
      
      // Inject pseudo-event for live recording
      if (isTaggingMode && activeRecording) {
          allEvents.push({
              id: 'RECORDING_PSEUDO',
              tagId: activeRecording.tagId,
              startTime: activeRecording.startTime,
              endTime: currentTime,
              notes: 'Recording...'
          });
      }

      if (filterTagId) {
          allEvents = allEvents.filter(e => e.tagId === filterTagId);
      }
      
      // Sort by start time
      allEvents.sort((a, b) => a.startTime - b.startTime);

      const lanes: TagEvent[][] = [];
      
      allEvents.forEach(event => {
          let placed = false;
          // Try to fit in existing lane
          for (let i = 0; i < lanes.length; i++) {
              const lane = lanes[i];
              const lastEvent = lane[lane.length - 1];
              // 0.05 buffer to prevent visual overlap
              if (event.startTime >= lastEvent.endTime + 0.05) {
                  lane.push(event);
                  placed = true;
                  break;
              }
          }
          // Create new lane
          if (!placed) {
              lanes.push([event]);
          }
      });
      return lanes;
  }, [tagEvents, activeRecording, currentTime, isTaggingMode, filterTagId]);

  // ... (Toggle Play, Mute, Zoom, Manual Seek, etc. same as before)
  const togglePlay = () => {
    if (countdownInterval.current) {
        clearInterval(countdownInterval.current);
        countdownInterval.current = null;
        setActiveFreezeFrameId(null);
        setCountdownValue(0);
        if (videoRef.current) videoRef.current.play();
        setIsPlaying(true);
        return;
    }
    if (videoRef.current) {
      if (isPlaying) {
        videoRef.current.pause();
        if (autoplay.active) {
            setAutoplay({ active: false, playlistId: null, eventIndex: -1 });
        }
      } else {
        videoRef.current.play();
      }
      setIsPlaying(!isPlaying);
    }
  };

  const toggleMute = () => {
    setIsMuted(!isMuted);
  };

  const handleZoomIn = () => {
      setTimelineZoom(prev => Math.min(20, prev + 1));
  };

  const handleZoomOut = () => {
      setTimelineZoom(prev => Math.max(1, prev - 1));
  };

  useEffect(() => {
      if (timelineContainerRef.current) {
          const container = timelineContainerRef.current;
          if (timelineZoom > 1) {
              const scrollWidth = container.scrollWidth;
              const clientWidth = container.clientWidth;
              const progress = currentTime / (duration || 1);
              const center = (progress * scrollWidth) - (clientWidth / 2);
              container.scrollLeft = center;
          } else {
              container.scrollLeft = 0;
          }
      }
  }, [currentTime, timelineZoom, duration]);

  const getFilteredEvents = () => {
      let events = [...tagEvents];
      if (filterTagId) {
          events = events.filter(e => e.tagId === filterTagId);
      }
      return events.sort((a, b) => a.startTime - b.startTime);
  };

  const handleManualSeek = (time: number) => {
      if (videoRef.current) {
          videoRef.current.currentTime = time;
          setCurrentTime(time);
          triggeredFreezeFrames.current.clear();
          if (countdownInterval.current) {
              clearInterval(countdownInterval.current);
              countdownInterval.current = null;
              setActiveFreezeFrameId(null);
              setCountdownValue(0);
              setIsPlaying(false);
          }
      }
  };

  const jumpPrevEvent = () => {
    const events = getFilteredEvents();
    if (!events.length || !videoRef.current) return;
    const now = videoRef.current.currentTime;
    const prev = [...events].reverse().find(e => e.startTime < now - 0.5);
    if (prev) {
        handleManualSeek(prev.startTime);
    } else if (now > 0.5) {
        handleManualSeek(0);
    }
  };

  const jumpNextEvent = () => {
      const events = getFilteredEvents();
      if (!events.length || !videoRef.current) return;
      const now = videoRef.current.currentTime;
      const next = events.find(e => e.startTime > now + 0.5);
      if (next) {
          handleManualSeek(next.startTime);
      }
  };

  const addFreezeFrame = () => {
      const current = videoRef.current?.currentTime || 0;
      const existing = freezeFrames.find(ff => Math.abs(ff.timestamp - current) < 0.5);
      if (!existing) {
          const newFF: FreezeFrame = {
              id: Date.now().toString(),
              timestamp: current,
              duration: 5
          };
          setFreezeFrames(prev => [...prev, newFF]);
      }
  };

  const deleteFreezeFrame = (id: string) => {
      setFreezeFrames(prev => prev.filter(ff => ff.id !== id));
      setShapes(prev => prev.filter(s => s.freezeFrameId !== id));
  };

  const updateFreezeFrameDuration = (id: string, duration: number) => {
      setFreezeFrames(prev => prev.map(ff => ff.id === id ? { ...ff, duration } : ff));
  };

  const handleTimeUpdate = () => {
    if (videoRef.current) {
      let time = videoRef.current.currentTime;
      const prevTime = lastTimeRef.current;
      
      if (time < prevTime - 0.5) {
          triggeredFreezeFrames.current.clear();
      }
      
      setCurrentTime(time);

      if (isPlaying) {
          let ff = undefined;
          if (time > prevTime && (time - prevTime) < 1.0) {
              const candidates = freezeFrames.filter(f => f.timestamp > prevTime && f.timestamp <= time + 0.05 && !triggeredFreezeFrames.current.has(f.id));
              if (candidates.length > 0) {
                  candidates.sort((a, b) => a.timestamp - b.timestamp);
                  ff = candidates[0];
              }
          } else {
              ff = freezeFrames.find(f => Math.abs(f.timestamp - time) < 0.1 && !triggeredFreezeFrames.current.has(f.id)); 
          }

          if (ff) {
              videoRef.current.pause();
              videoRef.current.currentTime = ff.timestamp;
              time = ff.timestamp;
              setCurrentTime(time);
              setIsPlaying(false);
              triggeredFreezeFrames.current.add(ff.id);
              setActiveFreezeFrameId(ff.id);
              setCountdownValue(ff.duration);
              if (countdownInterval.current) {
                  clearInterval(countdownInterval.current);
                  countdownInterval.current = null;
              }
          }
      }
      
      lastTimeRef.current = time;

      if (autoplay.active && autoplay.playlistId) {
          const playlist = playlists.find(p => p.id === autoplay.playlistId);
          if (playlist && playlist.events.length > autoplay.eventIndex) {
              const currentEvent = playlist.events[autoplay.eventIndex];
              if (time >= currentEvent.endTime) {
                  const nextIndex = autoplay.eventIndex + 1;
                  if (nextIndex < playlist.events.length) {
                      const nextEvent = playlist.events[nextIndex];
                      setAutoplay(prev => ({ ...prev, eventIndex: nextIndex }));
                      if (videoRef.current) {
                          videoRef.current.currentTime = nextEvent.startTime;
                          if (videoRef.current.paused) videoRef.current.play();
                      }
                  } else {
                      setAutoplay({ active: false, playlistId: null, eventIndex: -1 });
                      setIsPlaying(false);
                      videoRef.current.pause();
                  }
              }
          }
      }
    }
  };

  const handleLoadedMetadata = () => {
    if (videoRef.current) {
      setDuration(videoRef.current.duration);
      videoRef.current.playbackRate = playbackRate;
      videoRef.current.muted = isMuted;
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const time = parseFloat(e.target.value);
    handleManualSeek(time);
    setMaskCache({ foreground: null, overlay: null, timestamp: -1, processedAt: 0 });
  };

  // ... (Playlist, Tagging, Marker, Drawing logic - same as before)
  const savePlaylist = () => {
      if (!playlistModal) return;
      if (playlistModal.mode === 'create') {
          const newId = Date.now().toString();
          setPlaylists(prev => [...prev, { id: newId, name: playlistModal.tempName || 'New Playlist', events: [] }]);
          setActivePlaylistId(newId);
      } else if (playlistModal.mode === 'edit' && playlistModal.playlistId) {
          setPlaylists(prev => prev.map(p => p.id === playlistModal.playlistId ? { ...p, name: playlistModal.tempName } : p));
      }
      setPlaylistModal(null);
  };

  const confirmDeletePlaylist = () => {
      if (playlistDeleteId) {
          setPlaylists(prev => prev.filter(p => p.id !== playlistDeleteId));
          if (activePlaylistId === playlistDeleteId) {
              setActivePlaylistId(playlists.find(p => p.id !== playlistDeleteId)?.id || '');
          }
          setPlaylistDeleteId(null);
      }
  };

  const removeEventFromPlaylist = (playlistId: string, eventIndex: number) => {
      setPlaylists(prev => prev.map(p => {
          if (p.id === playlistId) {
              const newEvents = [...p.events];
              newEvents.splice(eventIndex, 1);
              return { ...p, events: newEvents };
          }
          return p;
      }));
  };

  const reorderPlaylistEvents = (playlistId: string, fromIndex: number, toIndex: number) => {
      setPlaylists(prev => prev.map(p => {
          if (p.id === playlistId) {
              const newEvents = [...p.events];
              const [moved] = newEvents.splice(fromIndex, 1);
              newEvents.splice(toIndex, 0, moved);
              return { ...p, events: newEvents };
          }
          return p;
      }));
  };

  const startPlaylistAutoplay = (playlistId: string) => {
      const playlist = playlists.find(p => p.id === playlistId);
      if (playlist && playlist.events.length > 0) {
          const startEvent = playlist.events[0];
          setAutoplay({ active: true, playlistId, eventIndex: 0 });
          if (videoRef.current) {
              videoRef.current.currentTime = startEvent.startTime;
              videoRef.current.play();
              setIsPlaying(true);
          }
      }
  };

  const handleTagClick = (tagId: string) => {
      const tag = tags.find(t => t.id === tagId);
      if (!tag) return;

      if (isTaggingMode) {
          // Check if Quick Code (Lead/Lag) is enabled for this tag
          if (tag.leadLagEnabled) {
              // Single click creation
              const pre = tag.preTime ?? 10;
              const post = tag.postTime ?? 10;
              const start = Math.max(0, currentTime - pre);
              const end = Math.min(duration, currentTime + post);
              
              const newEvent: TagEvent = {
                  id: Date.now().toString(),
                  tagId: tagId,
                  startTime: start,
                  endTime: end,
                  notes: '' // Initialize empty notes
              };
              setTagEvents(prev => [...prev, newEvent]);
              return;
          }

          if (activeRecording) {
              if (activeRecording.tagId === tagId) {
                  const newEvent: TagEvent = {
                      id: Date.now().toString(),
                      tagId: tagId,
                      startTime: activeRecording.startTime,
                      endTime: currentTime
                  };
                  setTagEvents(prev => [...prev, newEvent]);
                  setActiveRecording(null);
              } else {
                  const newEvent: TagEvent = {
                      id: Date.now().toString(),
                      tagId: activeRecording.tagId,
                      startTime: activeRecording.startTime,
                      endTime: currentTime
                  };
                  setTagEvents(prev => [...prev, newEvent]);
                  setActiveRecording({ tagId, startTime: currentTime });
              }
          } else {
              setActiveRecording({ tagId, startTime: currentTime });
          }
      } else {
          setFilterTagId(current => current === tagId ? null : tagId);
      }
  };

  const cancelRecording = useCallback(() => {
      if (activeRecording) {
          setActiveRecording(null);
      }
  }, [activeRecording]);

  const addSelectedToPlaylist = () => {
    if (selectedEventIds.size === 0) return;
    setPlaylists(prev => prev.map(p => {
        if (p.id === activePlaylistId) {
            const newEvents = tagEvents.filter(e => selectedEventIds.has(e.id));
            return { ...p, events: [...p.events, ...newEvents] };
        }
        return p;
    }));
    const btn = document.getElementById('save-playlist-btn');
    if (btn) {
        btn.classList.add('bg-green-500');
        setTimeout(() => btn.classList.remove('bg-green-500'), 500);
    }
  };

  const handleEventContextMenu = (e: React.MouseEvent, eventId: string) => {
    e.preventDefault();
    e.stopPropagation();
    const menuHeight = 80;
    const windowHeight = window.innerHeight;
    let y = e.clientY;
    if (y + menuHeight > windowHeight) {
        y = windowHeight - menuHeight - 10;
    }
    setContextMenu({ x: e.clientX, y: y, eventId });
  };

  const handleEditEvent = () => {
      if (!contextMenu) return;
      const evt = tagEvents.find(e => e.id === contextMenu.eventId);
      if (evt) {
          setEditEventModal({ 
              isOpen: true, 
              eventId: evt.id, 
              startTime: evt.startTime, 
              endTime: evt.endTime,
              notes: evt.notes || '' 
          });
      }
      setContextMenu(null);
  };

  const saveEditedEvent = () => {
      if (!editEventModal) return;
      setTagEvents(prev => prev.map(e => {
          if (e.id === editEventModal.eventId) {
              return {
                  ...e,
                  startTime: editEventModal.startTime,
                  endTime: editEventModal.endTime,
                  notes: editEventModal.notes
              };
          }
          return e;
      }));
      setEditEventModal(null);
  };

  const handleDeleteEventRequest = () => {
      if (contextMenu) {
        setDeleteConfirmation(contextMenu.eventId);
        setContextMenu(null);
      } else if (editEventModal) {
        setDeleteConfirmation(editEventModal.eventId);
        setEditEventModal(null);
      }
  };

  const confirmDeleteEvent = () => {
      if (deleteConfirmation) {
          setTagEvents(prev => prev.filter(e => e.id !== deleteConfirmation));
          setPlaylists(prev => prev.map(p => ({
              ...p,
              events: p.events.filter(e => e.id !== deleteConfirmation)
          })));
          setDeleteConfirmation(null);
      }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const isCtrlOrMeta = e.ctrlKey || e.metaKey;
      const tag = tags.find(t => t.shortcut.toLowerCase() === e.key.toLowerCase());
      if (tag) {
          e.preventDefault();
          if (isTaggingMode) {
              handleTagClick(tag.id);
          } else {
              if (!isTaggingMode) {
                  setIsTaggingMode(true);
                  handleTagClick(tag.id);
              }
          }
          return;
      }
      if (isTaggingMode && e.key === 'Escape') {
          cancelRecording();
          setIsTaggingMode(false);
          return;
      }
      switch (e.code) {
        case 'Space':
          e.preventDefault();
          togglePlay();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          if (videoRef.current) handleManualSeek(Math.max(0, videoRef.current.currentTime - 5));
          break;
        case 'ArrowRight':
          e.preventDefault();
          if (videoRef.current) handleManualSeek(Math.min(duration, videoRef.current.currentTime + 5));
          break;
        case 'KeyZ':
          if (isCtrlOrMeta) {
              e.preventDefault();
              if (e.shiftKey) {
                  redo();
              } else {
                  undo();
              }
          }
          break;
        case 'KeyY':
            if (isCtrlOrMeta) {
                e.preventDefault();
                redo();
            }
            break;
        case 'Delete':
        case 'Backspace':
            e.preventDefault();
            if (selectedEventIds.size > 0) {
                 if (shapes.length > 0) clearAll();
            } else {
                clearAll();
            }
            break;
        case 'KeyA':
            if (isCtrlOrMeta) {
                e.preventDefault();
                setSelectedEventIds(new Set(tagEvents.map(e => e.id)));
            }
            break;
        case 'KeyS':
            if (isCtrlOrMeta) {
                e.preventDefault();
                addSelectedToPlaylist();
            }
            break;
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPlaying, duration, shapes, redoStack, isTaggingMode, tags, activeRecording, currentTime, tagEvents, selectedEventIds, activePlaylistId, autoplay, contextMenu, editEventModal]); 

  // --- Timeline Markers & Canvas Handlers (Same as before)
  const handleTimelineContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    if (!timelineContainerRef.current || duration === 0) return;
    const container = timelineContainerRef.current;
    const scrollLeft = container.scrollLeft;
    const rect = container.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const totalClickX = scrollLeft + clickX;
    const totalWidth = container.scrollWidth;
    const percentage = Math.max(0, Math.min(1, totalClickX / totalWidth));
    const time = percentage * duration;
    setMarkerModal({ isOpen: true, x: e.clientX, y: e.clientY - 160, mode: 'create', time: time, tempLabel: '', tempColor: '#ef4444' });
  };

  const handleMarkerContextMenu = (e: React.MouseEvent, marker: TimelineMarker) => {
    e.preventDefault();
    e.stopPropagation(); 
    setMarkerModal({ isOpen: true, x: e.clientX, y: e.clientY - 160, mode: 'edit', markerId: marker.id, tempLabel: marker.label, tempColor: marker.color });
  };

  const saveMarker = () => {
    if (!markerModal) return;
    if (markerModal.mode === 'create' && markerModal.time !== undefined) {
        setMarkers(prev => [...prev, { id: Date.now().toString(), time: markerModal.time!, label: markerModal.tempLabel || 'Marker', color: markerModal.tempColor }]);
    } else if (markerModal.mode === 'edit' && markerModal.markerId) {
        setMarkers(prev => prev.map(m => m.id === markerModal.markerId ? { ...m, label: markerModal.tempLabel, color: markerModal.tempColor } : m));
    }
    setMarkerModal(null);
  };

  const deleteMarker = () => {
      if (markerModal?.markerId) {
          setMarkers(prev => prev.filter(m => m.id !== markerModal.markerId));
          setMarkerModal(null);
      }
  };

  const jumpToMarker = (time: number) => {
      handleManualSeek(time);
  };

  const handleEventClick = (e: React.MouseEvent, eventId: string, time: number) => {
    e.stopPropagation();
    handleManualSeek(time);
    if (e.ctrlKey || e.metaKey) {
        const newSet = new Set(selectedEventIds);
        if (newSet.has(eventId)) newSet.delete(eventId);
        else newSet.add(eventId);
        setSelectedEventIds(newSet);
    } else {
        if (selectedEventIds.size === 1 && selectedEventIds.has(eventId)) {
            setSelectedEventIds(new Set()); 
        } else {
            setSelectedEventIds(new Set([eventId]));
        }
    }
  };

  const handleCanvasClick = (e: React.MouseEvent) => {
      if (tool === null && selectedEventIds.size > 0 && !isDrawing) {
          setSelectedEventIds(new Set());
      }
  };

  const handleEventUpdate = (start: number, end: number) => {
      if (selectedEventIds.size !== 1) return;
      const eventId = Array.from(selectedEventIds)[0];
      setTagEvents(prev => prev.map(e => {
          if (e.id === eventId) return { ...e, startTime: start, endTime: end };
          return e;
      }));
  };

  const handleSidebarResize = useCallback((e: MouseEvent) => {
    if (isResizingSidebar) {
        const newWidth = document.body.clientWidth - e.clientX;
        setSidebarWidth(Math.max(250, Math.min(600, newWidth)));
    }
  }, [isResizingSidebar]);

  const handleSectionResize = useCallback((e: MouseEvent) => {
      if (isResizingSection && sidebarRef.current) {
          const sidebarRect = sidebarRef.current.getBoundingClientRect();
          const relativeY = e.clientY - sidebarRect.top;
          const percentage = (relativeY / sidebarRect.height) * 100;
          setEventSectionHeight(Math.max(10, Math.min(90, percentage)));
      }
  }, [isResizingSection]);

  useEffect(() => {
    if (isResizingSidebar) {
        window.addEventListener('mousemove', handleSidebarResize);
        window.addEventListener('mouseup', () => setIsResizingSidebar(false));
    }
    if (isResizingSection) {
        window.addEventListener('mousemove', handleSectionResize);
        window.addEventListener('mouseup', () => setIsResizingSection(false));
    }
    return () => {
        window.removeEventListener('mousemove', handleSidebarResize);
        window.removeEventListener('mousemove', handleSectionResize);
    };
  }, [isResizingSidebar, isResizingSection, handleSidebarResize, handleSectionResize]);

  // ... (Masking, Capture Sprite, Drawing logic - same as before)
  const computeMaskingLayers = useCallback(async () => {
    try {
        const video = videoRef.current;
        if (!video || !maskSettings.enabled || isPlaying) return;
        if (video.seeking) return;
        setIsProcessingMask(true);
        const width = video.videoWidth;
        const height = video.videoHeight;
        if (width === 0 || height === 0) {
            setIsProcessingMask(false);
            return;
        }
        if (!offscreenCanvasRef.current) {
          offscreenCanvasRef.current = new OffscreenCanvas(width, height);
        }
        const offCtx = offscreenCanvasRef.current.getContext('2d') as OffscreenCanvasRenderingContext2D;
        offscreenCanvasRef.current.width = width;
        offscreenCanvasRef.current.height = height;
        offCtx.drawImage(video, 0, 0, width, height);
        const frameData = offCtx.getImageData(0, 0, width, height);
        const data = frameData.data;
        const foregroundImageData = offCtx.createImageData(width, height);
        const fgData = foregroundImageData.data;
        const overlayImageData = offCtx.createImageData(width, height);
        const ovData = overlayImageData.data;
        const sensitivityThreshold = maskSettings.sensitivity; 
        const hMin = 75 - (sensitivityThreshold * 0.4); 
        const hMax = 155 + (sensitivityThreshold * 0.4); 
        const sMin = 0.15;
        const lMin = 0.15;
        const lMax = 0.85;
        let greenCount = 0;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const [h, s, l] = rgbToHsl(r, g, b);
          const isGreen = (h >= hMin && h <= hMax) && (s >= sMin) && (l >= lMin && l <= lMax);
          if (isGreen) {
            greenCount++;
            fgData[i + 3] = 0; 
            ovData[i] = 239; 
            ovData[i + 1] = 68;
            ovData[i + 2] = 68; 
            ovData[i + 3] = 102;
          } else {
            fgData[i] = r;
            fgData[i + 1] = g;
            fgData[i + 2] = b;
            fgData[i + 3] = 255;
            ovData[i + 3] = 0;
          }
        }
        
        const isValidGreenScreen = (greenCount / (width * height)) > 0.001;
        
        const fgBitmap = isValidGreenScreen ? await createImageBitmap(foregroundImageData) : null;
        const ovBitmap = isValidGreenScreen ? await createImageBitmap(overlayImageData) : null;
        setMaskCache({ foreground: fgBitmap, overlay: ovBitmap, timestamp: video.currentTime, processedAt: Date.now() });
        setIsProcessingMask(false);
    } catch (error) {
        console.error('Masking error:', error);
        setIsProcessingMask(false);
    }
  }, [maskSettings, isPlaying]);

  useEffect(() => {
    if (isPlaying) {
      setMaskCache({ foreground: null, overlay: null, timestamp: -1, processedAt: 0 });
    } else if (!isPlaying && maskSettings.enabled) {
      const timeout = setTimeout(() => { computeMaskingLayers(); }, 50);
      return () => clearTimeout(timeout);
    } else if (!maskSettings.enabled && maskCache.foreground) {
      setMaskCache({ foreground: null, overlay: null, timestamp: -1, processedAt: 0 });
    }
  }, [isPlaying, maskSettings.enabled, maskSettings.sensitivity, currentTime]);

  const captureSprite = async (rect: Rect): Promise<{ sprite: ImageBitmap, patch: ImageBitmap, box: Rect } | null> => {
    const video = videoRef.current;
    if (!video) return null;
    const w = Math.ceil(rect.w);
    const h = Math.ceil(rect.h);
    if (w <= 0 || h <= 0) return null;
    let bgX = rect.x + w * 1.5;
    if (bgX + w > video.videoWidth) bgX = rect.x - w * 1.5;
    if (bgX < 0) bgX = 0;
    const bgY = rect.y;
    const cropCanvas = new OffscreenCanvas(w, h);
    const ctx = cropCanvas.getContext('2d');
    const bgCanvas = new OffscreenCanvas(w, h);
    const bgCtx = bgCanvas.getContext('2d');
    if (!ctx || !bgCtx) return null;
    if (maskSettings.enabled && maskCache.foreground) {
        ctx.drawImage(maskCache.foreground, rect.x, rect.y, w, h, 0, 0, w, h);
    } else {
        ctx.drawImage(video, rect.x, rect.y, w, h, 0, 0, w, h);
    }
    bgCtx.drawImage(video, bgX, bgY, w, h, 0, 0, w, h);
    return { sprite: await createImageBitmap(cropCanvas), patch: await createImageBitmap(bgCanvas), box: rect };
  };

  const getVideoSpacePoint = (e: React.MouseEvent | MouseEvent): Point => {
    if (!canvasRef.current || !videoRef.current) return { x: 0, y: 0 };
    const rect = canvasRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const layout = getVideoLayout(canvasRef.current, videoRef.current);
    return { x: (x - layout.x) / layout.scale, y: (y - layout.y) / layout.scale };
  };

  const startDrawing = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    handleCanvasClick(e);
    if (tool === null) return;
    if (tool === 'masking') return;
    if (isPlaying) togglePlay();
    if (videoRef.current && !videoRef.current.paused) {
       videoRef.current.pause();
       setIsPlaying(false);
    }
    const startPoint = getVideoSpacePoint(e);
    if (tool === 'player-move') {
        if (playerMoveState === 'idle') {
            setPlayerSelectionRect({ x: startPoint.x, y: startPoint.y, w: 0, h: 0 });
            setPlayerMoveState('selecting');
        } else if (playerMoveState === 'moving') {
            finishDrawing(e);
        }
        return;
    }
    if (tool === 'spotlight' || tool === 'lens') {
         setIsDrawing(true);
         return;
    }
    if (tool === 'connected-circle') {
        setCurrentDragStart(startPoint);
        setIsDrawing(true);
    } else if (tool === 'circle') {
        setCurrentDragStart(startPoint);
        setIsDrawing(true);
        setActivePoints([startPoint]);
    } else if (tool === 'polygon') {
      setActivePoints(prev => [...prev, startPoint]);
    } else if (tool === 'pen') {
      setIsDrawing(true);
      setActivePoints([startPoint]);
    } else if (tool === 'arrow' && arrowSettings.isFreehand) {
        setIsDrawing(true);
        setActivePoints([startPoint]);
    } else {
      setIsDrawing(true);
      setActivePoints([startPoint]);
    }
  };

  const drawPreview = (e: React.MouseEvent) => {
    if (tool === 'masking') return;
    const currentPoint = getVideoSpacePoint(e);
    mousePosRef.current = currentPoint; 
    if (tool === 'player-move') {
        if (playerMoveState === 'selecting' && playerSelectionRect) {
            const w = currentPoint.x - playerSelectionRect.x;
            const h = currentPoint.y - playerSelectionRect.y;
        }
        return;
    }
    if (!isDrawing && tool === 'connected-circle') { return; }
    if (isDrawing && (tool === 'pen' || (tool === 'arrow' && arrowSettings.isFreehand))) {
        setActivePoints(prev => [...prev, currentPoint]);
        return;
    }
  };

  const finishDrawing = (e: React.MouseEvent) => {
    if (tool === null || tool === 'masking') return;
    const currentPoint = getVideoSpacePoint(e);
    const activeFFId = freezeFrames.find(ff => Math.abs(ff.timestamp - currentTime) < 0.1)?.id;
    if (tool === 'player-move') {
        if (playerMoveState === 'selecting' && playerSelectionRect) {
            const w = currentPoint.x - playerSelectionRect.x;
            const h = currentPoint.y - playerSelectionRect.y;
            if (Math.abs(w) < 10 || Math.abs(h) < 10) {
                setPlayerMoveState('idle');
                setPlayerSelectionRect(null);
                return;
            }
            const finalRect: Rect = { x: w > 0 ? playerSelectionRect.x : currentPoint.x, y: h > 0 ? playerSelectionRect.y : currentPoint.y, w: Math.abs(w), h: Math.abs(h) };
            captureSprite(finalRect).then(result => {
                if (result) {
                    setCapturedSprite(result);
                    setPlayerMoveState('moving');
                } else {
                    setPlayerMoveState('idle');
                }
            });
            setPlayerSelectionRect(null);
        } else if (playerMoveState === 'moving' && capturedSprite) {
            const { box } = capturedSprite;
            const destCenter = currentPoint;
             const newShape: Shape = {
                id: Date.now().toString(), type: 'player-move', points: [ { x: box.x + box.w/2, y: box.y + box.h/2 }, destCenter ], box: box, color: currentColor, strokeWidth: strokeWidth, img: capturedSprite.sprite, bgImg: capturedSprite.patch, timestamp: Date.now(), freezeFrameId: activeFFId
             };
             addShape(newShape);
             setPlayerMoveState('idle');
             setCapturedSprite(null);
        }
        return;
    }
    if (tool === 'spotlight' && isDrawing) {
        setIsDrawing(false);
        const newShape: Shape = { id: Date.now().toString(), type: 'spotlight', points: [currentPoint], color: '#ffffff', strokeWidth: 1, timestamp: Date.now(), freezeFrameId: activeFFId, spotlightConfig: { size: spotlightSettings.size, intensity: spotlightSettings.intensity, rotation: spotlightSettings.rotation, particles: createParticles(30) } };
        addShape(newShape);
        return;
    }
    if (tool === 'lens' && isDrawing) {
        setIsDrawing(false);
        const newShape: Shape = { id: Date.now().toString(), type: 'lens', points: [currentPoint], color: '#ffffff', strokeWidth: 1, timestamp: Date.now(), freezeFrameId: activeFFId, lensConfig: { radius: lensSettings.size, zoom: lensSettings.zoom } };
        addShape(newShape);
        return;
    }
    if (tool === 'connected-circle') {
        if (isDrawing && currentDragStart) {
            const radius = getDistance(currentDragStart, currentPoint);
            if (activePoints.length >= 2) {
                const distToStart = getDistance(currentPoint, activePoints[0]);
                if (distToStart < 40) { 
                     const newShape: Shape = { id: Date.now().toString(), type: 'connected-circle', points: [...activePoints], color: currentColor, strokeWidth: strokeWidth, timestamp: Date.now(), ringConfig: { tilt: ringSettings.tilt }, isClosed: true, isFilled: ringSettings.isFilled, freezeFrameId: activeFFId };
                    addShape(newShape);
                    setActivePoints([]);
                    setIsDrawing(false);
                    setCurrentDragStart(null);
                    return;
                }
            }
            if (radius > 5) {
                setActivePoints(prev => [...prev, { x: currentDragStart.x, y: currentDragStart.y, r: radius, timestamp: Date.now() }]);
            }
            setIsDrawing(false);
            setCurrentDragStart(null);
        }
        return;
    }
    if (tool === 'polygon') return; 
    if (isDrawing) {
      setIsDrawing(false);
      let pointsToSave = [activePoints[0], currentPoint];
      if (tool === 'circle' && currentDragStart) pointsToSave = [currentDragStart, currentPoint];
      if (tool === 'pen' || (tool === 'arrow' && arrowSettings.isFreehand)) pointsToSave = [...activePoints, currentPoint];
      const newShape: Shape = { id: Date.now().toString(), type: tool, points: pointsToSave, color: currentColor, strokeWidth: strokeWidth, isDashed: arrowSettings.isDashed, isFreehand: arrowSettings.isFreehand, timestamp: Date.now(), ringConfig: (tool === 'circle') ? { tilt: ringSettings.tilt } : undefined, freezeFrameId: activeFFId };
      addShape(newShape);
      setActivePoints([]);
      setCurrentDragStart(null);
    }
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    const activeFFId = freezeFrames.find(ff => Math.abs(ff.timestamp - currentTime) < 0.1)?.id;
    if (tool === 'polygon' && activePoints.length > 2) {
        const newShape: Shape = { id: Date.now().toString(), type: tool, points: [...activePoints], color: currentColor, strokeWidth: strokeWidth, isClosed: true, timestamp: Date.now(), freezeFrameId: activeFFId };
        addShape(newShape);
        setActivePoints([]);
    }
    if (tool === 'connected-circle') {
        if (activePoints.length > 0) {
            const newShape: Shape = { id: Date.now().toString(), type: 'connected-circle', points: [...activePoints], color: currentColor, strokeWidth: strokeWidth, timestamp: 0, ringConfig: { tilt: ringSettings.tilt }, isClosed: false, freezeFrameId: activeFFId };
            addShape(newShape);
        }
        setActivePoints([]);
        setIsDrawing(false);
        setCurrentDragStart(null);
    }
  };

  const handleContextMenu = (e: React.MouseEvent) => {
      e.preventDefault();
      if (activePoints.length > 0 || isDrawing || playerMoveState !== 'idle') {
          setActivePoints([]);
          setIsDrawing(false);
          setPlayerMoveState('idle');
          setPlayerSelectionRect(null);
          setCapturedSprite(null);
          setCurrentDragStart(null);
          renderCanvas(); 
      }
  };

  const addShape = (shape: Shape) => {
    const newShapes = [...shapes, shape];
    setShapes(newShapes);
    setRedoStack([]); 
  };

  const undo = () => {
    if (shapes.length === 0) return;
    const last = shapes[shapes.length - 1];
    setRedoStack([...redoStack, [last]]); 
    setShapes(shapes.slice(0, -1));
  };

  const redo = () => {
    if (redoStack.length === 0) return;
    const nextGroup = redoStack[redoStack.length - 1];
    const next = nextGroup[0]; 
    setShapes([...shapes, next]);
    setRedoStack(redoStack.slice(0, -1));
  };

  const clearAll = () => {
    setShapes([]);
    setRedoStack([]);
    setActivePoints([]);
    setIsDrawing(false);
    setCurrentDragStart(null);
    setPlayerMoveState('idle');
    setPlayerSelectionRect(null);
    setCapturedSprite(null);
  };

  const confirmClose = () => {
      onClose();
  };

  const drawActiveChain = (ctx: CanvasRenderingContext2D, scale: number) => {
    if (tool !== 'connected-circle' || activePoints.length === 0) return;
    const now = Date.now();
    if (activePoints.length > 1) {
      for (let i = 0; i < activePoints.length - 1; i++) {
        const c1 = activePoints[i];
        const c2 = activePoints[i + 1];
        const startTime = c2.timestamp || 0;
        const pulseAge = Math.max(0, now - startTime);
        drawTangentLine(ctx, c1, c2, c1.r || 40, c2.r || 40, currentColor, strokeWidth / scale, 1, pulseAge);
      }
    }
    activePoints.forEach(p => {
      draw3DRing(ctx, p.x, p.y, p.r || 40, currentColor, ringSettings.tilt, strokeWidth / scale, p.timestamp || now);
    });
  };

  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !videoRef.current) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const video = videoRef.current;
    const layout = getVideoLayout(canvas, video);
    const { x, y, w, h, scale } = layout;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const currentVideoTime = video ? video.currentTime : 0;
    const isMaskSynced = maskCache.timestamp !== -1 && Math.abs(maskCache.timestamp - currentVideoTime) < 0.15;
    
    let ffAlpha = 1;
    let shouldRenderDrawings = true;
    if (!isPlaying && maskSettings.enabled && maskCache.processedAt > 0 && isMaskSynced) {
        const age = Date.now() - maskCache.processedAt;
        const fadeDuration = 800; // 800ms fade in for telestrations
        if (age < fadeDuration) ffAlpha = Math.min(1, age / fadeDuration);
        else ffAlpha = 1;
    } else if (!isPlaying && maskSettings.enabled && (!isMaskSynced || maskCache.processedAt === 0)) {
        ffAlpha = 0; // Don't show shapes until mask is ready
        shouldRenderDrawings = false; 
    }

    if (maskSettings.enabled && !isPlaying && maskSettings.showOverlay && maskCache.overlay && isMaskSynced) {
        ctx.drawImage(maskCache.overlay, x, y, w, h);
    }
    
    if (shouldRenderDrawings) {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(scale, scale);
        const activeFF = freezeFrames.find(ff => Math.abs(ff.timestamp - currentTime) < 0.1);
        shapes.forEach(shape => {
            let shouldRender = false;
            if (!shape.freezeFrameId) shouldRender = true; 
            else if (activeFF && activeFF.id === shape.freezeFrameId && !isPlaying) { shouldRender = true; }
            else if (activeFreezeFrameId === shape.freezeFrameId) { shouldRender = true; }
            if (shouldRender) {
                if (shape.type === 'player-move' || shape.type === 'lens') return; 
                const alphaToUse = ffAlpha;
                if (shape.type === 'curved-arrow') drawShapeOnCanvas(shape, scale, 'shadow', alphaToUse);
                else drawShapeOnCanvas(shape, scale, 'full', alphaToUse);
            }
        });
        
        ctx.save();
        ctx.globalAlpha = ffAlpha;
        if (isDrawing && (tool === 'pen' || (tool === 'arrow' && arrowSettings.isFreehand)) && activePoints.length > 0) {
            if (tool === 'arrow') {
                drawFreehandArrow(ctx, activePoints, currentColor, strokeWidth / scale, arrowSettings.isDashed, Date.now(), false);
            } else {
                drawShapeOnCanvas({ id: 'active_pen', type: 'pen', points: activePoints, color: currentColor, strokeWidth: strokeWidth, timestamp: 0 }, scale, 'full', ffAlpha);
            }
        }
        if (tool === 'connected-circle' && activePoints.length > 0) {
            drawActiveChain(ctx, scale);
        }
        ctx.restore();
        
        ctx.restore();
    }
    if (maskSettings.enabled && !isPlaying && maskCache.foreground && isMaskSynced) {
        ctx.drawImage(maskCache.foreground, x, y, w, h);
    }
    if (shouldRenderDrawings) {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(scale, scale);
        const activeFF = freezeFrames.find(ff => Math.abs(ff.timestamp - currentTime) < 0.1);
        shapes.forEach(shape => {
            let shouldRender = false;
            if (!shape.freezeFrameId) shouldRender = true; 
            else if (activeFF && activeFF.id === shape.freezeFrameId && !isPlaying) { shouldRender = true; }
            else if (activeFreezeFrameId === shape.freezeFrameId) { shouldRender = true; }
            if (shouldRender) {
                const alphaToUse = ffAlpha;
                if (shape.type === 'curved-arrow') drawShapeOnCanvas(shape, scale, 'body', alphaToUse);
                if (shape.type === 'player-move') drawShapeOnCanvas(shape, scale, 'full', alphaToUse);
                if (shape.type === 'lens' && video) {
                    if (shape.lensConfig && shape.points[0]) {
                        ctx.save();
                        ctx.globalAlpha = ffAlpha;
                        drawLens(ctx, shape.points[0], shape.lensConfig.radius, shape.lensConfig.zoom, video, scale);
                        ctx.restore();
                    }
                }
            }
        });
        ctx.restore();
    }
  }, [shapes, isDrawing, activePoints, tool, currentColor, strokeWidth, maskSettings, maskCache, isPlaying, playerMoveState, ringSettings.tilt, arrowSettings, spotlightSettings, lensSettings, freezeFrames, activeFreezeFrameId]);

  useEffect(() => {
    let animationFrameId: number;
    const animate = () => {
        renderCanvas();
        animationFrameId = requestAnimationFrame(animate);
    };
    animate();
    return () => cancelAnimationFrame(animationFrameId);
  }, [renderCanvas]);

  const drawShapeOnCanvas = (shape: Shape, scale: number, renderMode: 'full' | 'shadow' | 'body' = 'full', ffAlpha: number = 1) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save(); 
    if (shape.timestamp > 0 && !shape.freezeFrameId && shape.type !== 'curved-arrow' && shape.type !== 'player-move' && shape.type !== 'spotlight' && shape.type !== 'lens' && shape.type !== 'arrow') {
        const age = Date.now() - shape.timestamp;
        const fadeDuration = 300; 
        if (age < fadeDuration) ctx.globalAlpha = Math.min(1, age / fadeDuration) * ffAlpha;
        else ctx.globalAlpha = ffAlpha;
    } else {
        ctx.globalAlpha = ffAlpha;
    }
    ctx.strokeStyle = shape.color; ctx.lineWidth = shape.strokeWidth / scale; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.fillStyle = shape.color;
    const { points, type } = shape;
    if (points.length < 1) { ctx.restore(); return; }
    const p1 = points[0];
    const p2 = points[points.length - 1];
    ctx.beginPath();
    switch (type) {
        case 'pen': if (points.length < 2) { ctx.beginPath(); ctx.arc(points[0].x, points[0].y, (shape.strokeWidth / scale) / 2, 0, Math.PI * 2); ctx.fill(); } else { ctx.beginPath(); ctx.moveTo(points[0].x, points[0].y); for (let i = 1; i < points.length - 2; i++) { const xc = (points[i].x + points[i + 1].x) / 2; const yc = (points[i].y + points[i + 1].y) / 2; ctx.quadraticCurveTo(points[i].x, points[i].y, xc, yc); } if (points.length > 2) ctx.quadraticCurveTo(points[points.length - 2].x, points[points.length - 2].y, points[points.length - 1].x, points[points.length - 1].y); else ctx.lineTo(points[1].x, points[1].y); ctx.stroke(); } break;
        case 'line': ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke(); break;
        case 'arrow': if (shape.isFreehand) drawFreehandArrow(ctx, points, shape.color, shape.strokeWidth / scale, shape.isDashed || false, shape.timestamp, false); else drawProArrow(ctx, p1, p2, shape.color, shape.strokeWidth / scale, shape.isDashed || false, shape.timestamp); break;
        case 'curved-arrow': drawCurvedArrow(ctx, p1, p2, shape.color, shape.strokeWidth / scale, shape.isDashed || false, shape.timestamp, renderMode); break;
        case 'circle': const radius = getDistance(p1, p2); draw3DRing(ctx, p1.x, p1.y, radius, shape.color, shape.ringConfig?.tilt ?? 65, shape.strokeWidth / scale, shape.timestamp); break;
        case 'polygon': if (points.length < 1) break; ctx.beginPath(); ctx.moveTo(points[0].x, points[0].y); points.slice(1).forEach(p => ctx.lineTo(p.x, p.y)); if (shape.isClosed) { ctx.closePath(); ctx.save(); ctx.globalAlpha = ctx.globalAlpha * 0.2; ctx.fillStyle = shape.color; ctx.fill(); ctx.restore(); } ctx.stroke(); ctx.save(); if (shape.isClosed) { points.forEach(p => { ctx.beginPath(); ctx.fillStyle = shape.color; ctx.arc(p.x, p.y, 4 / scale, 0, Math.PI * 2); ctx.fill(); ctx.lineWidth = 2 / scale; ctx.strokeStyle = '#ffffff'; ctx.stroke(); }); } ctx.restore(); break;
        case 'connected-circle': const now = Date.now(); if (shape.isClosed && shape.isFilled && points.length > 2) { ctx.save(); ctx.beginPath(); ctx.moveTo(points[0].x, points[0].y); points.slice(1).forEach(p => ctx.lineTo(p.x, p.y)); ctx.closePath(); ctx.fillStyle = fadeColor(shape.color, 0.2); ctx.fill(); ctx.restore(); } if (points.length > 1) { for (let i = 0; i < points.length - 1; i++) { const c1 = points[i]; const c2 = points[i + 1]; const startTime = c2.timestamp || shape.timestamp || 0; const pulseAge = Math.max(0, now - startTime); drawTangentLine(ctx, c1, c2, c1.r || 40, c2.r || 40, shape.color, shape.strokeWidth / scale, 1, pulseAge); } if (shape.isClosed) { const last = points[points.length - 1]; const first = points[0]; const startTime = shape.timestamp || 0; const pulseAge = Math.max(0, now - startTime); drawTangentLine(ctx, last, first, last.r || 40, first.r || 40, shape.color, shape.strokeWidth / scale, 1, pulseAge); } } points.forEach(p => { draw3DRing(ctx, p.x, p.y, p.r || 40, shape.color, shape.ringConfig?.tilt ?? 65, shape.strokeWidth / scale, p.timestamp || shape.timestamp); }); break;
        case 'player-move': if (shape.img && shape.box && points.length >= 2) { const originCenter = points[0]; const destCenter = points[1]; const { w, h } = shape.box; if (shape.bgImg) ctx.drawImage(shape.bgImg, shape.box.x, shape.box.y, w, h); ctx.beginPath(); ctx.strokeStyle = shape.color; ctx.lineWidth = shape.strokeWidth / scale; ctx.moveTo(originCenter.x, originCenter.y); ctx.lineTo(destCenter.x, destCenter.y); ctx.stroke(); drawArrowHead(ctx, originCenter, destCenter, (shape.strokeWidth * 4) / scale); ctx.save(); ctx.shadowColor = 'black'; ctx.shadowBlur = 10 / scale; ctx.drawImage(shape.img, destCenter.x - w/2, destCenter.y - h/2, w, h); ctx.restore(); } break;
        case 'spotlight': if (shape.spotlightConfig) drawSpotlight(ctx, points[0].x, points[0].y, shape.spotlightConfig.size, shape.spotlightConfig.intensity, shape.spotlightConfig.rotation, shape.spotlightConfig.particles, shape.timestamp); break;
    }
    ctx.restore();
  };

  useEffect(() => {
    const syncSize = () => {
      if (containerRef.current && canvasRef.current) {
        const { clientWidth, clientHeight } = containerRef.current;
        canvasRef.current.width = clientWidth;
        canvasRef.current.height = clientHeight;
      }
    };
    const resizeObserver = new ResizeObserver(syncSize);
    if (containerRef.current) resizeObserver.observe(containerRef.current);
    window.addEventListener('resize', syncSize);
    syncSize();
    return () => {
        window.removeEventListener('resize', syncSize);
        resizeObserver.disconnect();
    };
  }, [videoUrl, isTimelineExpanded]);

  const handleColorRightClick = (e: React.MouseEvent, id: number) => {
    e.preventDefault();
    const input = document.createElement('input');
    input.type = 'color';
    input.value = colors.find(c => c.id === id)?.value || '#ffffff';
    input.onchange = (ev) => {
      const val = (ev.target as HTMLInputElement).value;
      setColors(prev => prev.map(c => c.id === id ? { ...c, value: val } : c));
    };
    input.click();
  };

  const renderPropertiesPanel = () => {
      if (tool === null) {
          return (
              <div className="space-y-6">
                  <div className="flex items-center gap-3 mb-6">
                      <div className="p-2 bg-blue-500/20 rounded-lg"><Snowflake className="w-5 h-5 text-blue-500" /></div>
                      <div><h3 className="font-semibold text-white">Freeze Frames</h3><p className="text-xs text-gray-400">Persistent Telestrations</p></div>
                  </div>
                  {activeFreezeFrameId ? (
                      <div className="bg-blue-900/30 border border-blue-500/50 rounded-xl p-4 flex flex-col items-center justify-center space-y-2 animate-pulse">
                          <span className="text-xs font-bold text-blue-300 uppercase tracking-widest">Active Freeze</span>
                          <div className="text-4xl font-black text-white font-mono">{countdownValue.toFixed(1)}s</div>
                          <div className="h-1 w-full bg-blue-900/50 rounded-full overflow-hidden mt-2">
                              <motion.div className="h-full bg-blue-400" initial={{ width: "100%" }} animate={{ width: "0%" }} transition={{ duration: countdownValue, ease: "linear" }} />
                          </div>
                      </div>
                  ) : (
                      <div className="space-y-4">
                          <button onClick={addFreezeFrame} disabled={isPlaying} className="w-full py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg flex items-center justify-center gap-2 font-medium disabled:opacity-50 disabled:cursor-not-allowed">
                              <PlusCircle className="w-4 h-4" /> Add Freeze Frame
                          </button>
                          <div className="space-y-2">
                              {freezeFrames.length === 0 && <div className="text-center py-8 text-gray-500 text-sm italic">Pause video to add frames</div>}
                              {freezeFrames.sort((a,b) => a.timestamp - b.timestamp).map(ff => (
                                  <div key={ff.id} className="bg-[#111] border border-[#333] rounded-lg p-2 group">
                                      <div className="flex items-center justify-between mb-2">
                                          <div className="flex items-center gap-2 text-blue-400 font-mono text-xs cursor-pointer hover:underline" onClick={() => { handleManualSeek(ff.timestamp); if(videoRef.current) { videoRef.current.pause(); setIsPlaying(false); } }}>
                                              <Clock className="w-3 h-3" /> {formatTime(ff.timestamp)}
                                          </div>
                                          <button onClick={() => deleteFreezeFrame(ff.id)} className="p-1 text-gray-500 hover:text-red-400"><Trash2 className="w-3 h-3" /></button>
                                      </div>
                                      <div className="flex items-center gap-2 bg-[#222] rounded px-2 py-1">
                                          <Timer className="w-3 h-3 text-gray-400" />
                                          <span className="text-[10px] text-gray-400 uppercase">Duration</span>
                                          <input type="number" min="1" max="60" value={ff.duration} onChange={(e) => updateFreezeFrameDuration(ff.id, parseFloat(e.target.value))} className="flex-1 bg-transparent text-right text-xs text-white focus:outline-none w-10 font-mono" />
                                          <span className="text-xs text-gray-500">s</span>
                                      </div>
                                  </div>
                              ))}
                          </div>
                      </div>
                  )}
              </div>
          );
      }

      if (tool === 'masking') {
          return (
              <div className="space-y-6">
                  <div className="flex items-center gap-3 mb-4">
                      <div className="p-2 bg-green-500/20 rounded-lg"><Layers className="w-5 h-5 text-green-500" /></div>
                      <div><h3 className="font-semibold text-white">Chroma Key</h3><p className="text-xs text-gray-400">Green Screen Masking</p></div>
                  </div>
                  <div className="flex items-center justify-between p-3 bg-[#111] border border-[#333] rounded-lg">
                      <span className="text-xs font-medium text-gray-300">Enable Effect</span>
                      <button onClick={() => setMaskSettings({...maskSettings, enabled: !maskSettings.enabled})} className={`w-10 h-5 rounded-full relative transition-colors ${maskSettings.enabled ? 'bg-green-500' : 'bg-gray-700'}`}>
                          <div className={`absolute top-1 w-3 h-3 bg-white rounded-full transition-all ${maskSettings.enabled ? 'left-6' : 'left-1'}`} />
                      </button>
                  </div>
                  {maskSettings.enabled && (
                      <div className="space-y-4 animate-in fade-in slide-in-from-top-2">
                          <div className="space-y-2">
                              <div className="flex justify-between"><label className="text-xs font-bold text-gray-400 uppercase">Sensitivity</label><span className="text-xs font-mono text-gray-500">{maskSettings.sensitivity}</span></div>
                              <input type="range" min="1" max="100" value={maskSettings.sensitivity} onChange={(e) => setMaskSettings({...maskSettings, sensitivity: parseInt(e.target.value)})} className="w-full h-1 bg-[#333] rounded-full appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-green-500" />
                          </div>
                          <div className="flex items-center gap-2 cursor-pointer" onClick={() => setMaskSettings({...maskSettings, showOverlay: !maskSettings.showOverlay})}>
                              {maskSettings.showOverlay ? <Eye className="w-4 h-4 text-green-400" /> : <EyeOff className="w-4 h-4 text-gray-500" />}
                              <span className="text-xs text-gray-300">Show Debug Overlay</span>
                          </div>
                          {isProcessingMask && <div className="text-[10px] text-yellow-500 animate-pulse flex items-center gap-1"><Activity className="w-3 h-3" /> Processing frames...</div>}
                      </div>
                  )}
              </div>
          );
      }

      if (tool === 'spotlight') {
          return (
              <div className="space-y-6">
                  <div className="flex items-center gap-3 mb-4"><div className="p-2 bg-yellow-500/20 rounded-lg"><Flashlight className="w-5 h-5 text-yellow-500" /></div><div><h3 className="font-semibold text-white">Spotlight</h3><p className="text-xs text-gray-400">Focus Attention</p></div></div>
                  <div className="space-y-4">
                      <div className="space-y-2"><div className="flex justify-between"><label className="text-xs font-bold text-gray-400 uppercase">Size</label><span className="text-xs font-mono text-gray-500">{spotlightSettings.size}px</span></div><input type="range" min="20" max="150" value={spotlightSettings.size} onChange={(e) => setSpotlightSettings({...spotlightSettings, size: parseInt(e.target.value)})} className="w-full h-1 bg-[#333] rounded-full appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-yellow-500" /></div>
                      <div className="space-y-2"><div className="flex justify-between"><label className="text-xs font-bold text-gray-400 uppercase">Intensity</label><span className="text-xs font-mono text-gray-500">{Math.round(spotlightSettings.intensity * 100)}%</span></div><input type="range" min="0.1" max="1" step="0.05" value={spotlightSettings.intensity} onChange={(e) => setSpotlightSettings({...spotlightSettings, intensity: parseFloat(e.target.value)})} className="w-full h-1 bg-[#333] rounded-full appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-yellow-500" /></div>
                      <div className="space-y-2"><div className="flex justify-between"><label className="text-xs font-bold text-gray-400 uppercase">Rotation</label><span className="text-xs font-mono text-gray-500">{(spotlightSettings.rotation * 90).toFixed(0)}°</span></div><input type="range" min="0.1" max="1" step="0.05" value={spotlightSettings.rotation} onChange={(e) => setSpotlightSettings({...spotlightSettings, rotation: parseFloat(e.target.value)})} className="w-full h-1 bg-[#333] rounded-full appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-yellow-500" /></div>
                  </div>
              </div>
          )
      }

      if (tool === 'lens') {
          return (
              <div className="space-y-6">
                  <div className="flex items-center gap-3 mb-4"><div className="p-2 bg-cyan-500/20 rounded-lg"><ZoomIn className="w-5 h-5 text-cyan-500" /></div><div><h3 className="font-semibold text-white">Zoom Lens</h3><p className="text-xs text-gray-400">Magnify Details</p></div></div>
                  <div className="space-y-4">
                      <div className="space-y-2"><div className="flex justify-between"><label className="text-xs font-bold text-gray-400 uppercase">Size</label><span className="text-xs font-mono text-gray-500">{lensSettings.size}px</span></div><input type="range" min="40" max="150" value={lensSettings.size} onChange={(e) => setLensSettings({...lensSettings, size: parseInt(e.target.value)})} className="w-full h-1 bg-[#333] rounded-full appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-cyan-500" /></div>
                      <div className="space-y-2"><div className="flex justify-between"><label className="text-xs font-bold text-gray-400 uppercase">Zoom</label><span className="text-xs font-mono text-gray-500">{lensSettings.zoom.toFixed(1)}x</span></div><input type="range" min="1.5" max="4.0" step="0.1" value={lensSettings.zoom} onChange={(e) => setLensSettings({...lensSettings, zoom: parseFloat(e.target.value)})} className="w-full h-1 bg-[#333] rounded-full appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-cyan-500" /></div>
                  </div>
              </div>
          )
      }

      // Default Drawing Tools
      return (
          <div className="space-y-6">
              <div className="flex items-center gap-3 mb-4">
                  <div className="p-2 bg-gray-800 rounded-lg"><Pen className="w-5 h-5 text-gray-300" /></div>
                  <div><h3 className="font-semibold text-white">Drawing Tools</h3><p className="text-xs text-gray-400">Customize Stroke</p></div>
              </div>
              <div className="space-y-4">
                  <div className="space-y-2">
                      <div className="flex justify-between"><label className="text-xs font-bold text-gray-400 uppercase">Stroke Width</label><span className="text-xs font-mono text-gray-500">{strokeWidth}px</span></div>
                      <input type="range" min="1" max="20" value={strokeWidth} onChange={(e) => setStrokeWidth(parseInt(e.target.value))} className="w-full h-1 bg-[#333] rounded-full appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white" />
                  </div>
                  
                  {tool === 'arrow' && (
                      <div className="space-y-2 pt-2 border-t border-[#333]">
                          <label className="flex items-center gap-2 cursor-pointer p-2 hover:bg-[#222] rounded"><input type="checkbox" checked={arrowSettings.isDashed} onChange={(e) => setArrowSettings({...arrowSettings, isDashed: e.target.checked})} className="rounded bg-[#333] border-gray-600 text-blue-600 focus:ring-0" /><span className="text-xs text-gray-300">Dashed Line</span></label>
                          <label className="flex items-center gap-2 cursor-pointer p-2 hover:bg-[#222] rounded"><input type="checkbox" checked={arrowSettings.isFreehand} onChange={(e) => setArrowSettings({...arrowSettings, isFreehand: e.target.checked})} className="rounded bg-[#333] border-gray-600 text-blue-600 focus:ring-0" /><span className="text-xs text-gray-300">Freehand Mode</span></label>
                      </div>
                  )}

                  {tool === 'curved-arrow' && (
                      <div className="space-y-2 pt-2 border-t border-[#333]">
                          <label className="flex items-center gap-2 cursor-pointer p-2 hover:bg-[#222] rounded"><input type="checkbox" checked={arrowSettings.isDashed} onChange={(e) => setArrowSettings({...arrowSettings, isDashed: e.target.checked})} className="rounded bg-[#333] border-gray-600 text-blue-600 focus:ring-0" /><span className="text-xs text-gray-300">Dashed Line</span></label>
                      </div>
                  )}

                  {(tool === 'circle' || tool === 'connected-circle') && (
                      <div className="space-y-4 pt-2 border-t border-[#333]">
                          <div className="space-y-2">
                              <div className="flex justify-between"><label className="text-xs font-bold text-gray-400 uppercase">3D Tilt</label><span className="text-xs font-mono text-gray-500">{ringSettings.tilt}°</span></div>
                              <input type="range" min="0" max="85" value={ringSettings.tilt} onChange={(e) => setRingSettings({...ringSettings, tilt: parseInt(e.target.value)})} className="w-full h-1 bg-[#333] rounded-full appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-blue-500" />
                          </div>
                          {tool === 'connected-circle' && (
                              <label className="flex items-center gap-2 cursor-pointer p-2 hover:bg-[#222] rounded"><input type="checkbox" checked={ringSettings.isFilled} onChange={(e) => setRingSettings({...ringSettings, isFilled: e.target.checked})} className="rounded bg-[#333] border-gray-600 text-blue-600 focus:ring-0" /><span className="text-xs text-gray-300">Filled Shape (if closed)</span></label>
                          )}
                      </div>
                  )}
              </div>
          </div>
      );
  };

  return (
    <div className="w-full h-full flex flex-col bg-[#0e0e0e] relative">
      {/* Top Bar */}
      <div className="h-14 bg-[#111] border-b border-[#222] flex items-center justify-between px-4 z-20 shrink-0 gap-4">
        {/* Left: Branding & Project Info */}
        <div className="flex items-center gap-4 shrink-0">
          <button onClick={() => setShowCloseConfirm(true)} className="flex items-center gap-2 text-gray-400 hover:text-white transition-colors">
              <ChevronLeft className="w-5 h-5" />
              <span className="text-xl font-bold bg-gradient-to-r from-blue-400 to-emerald-400 bg-clip-text text-transparent">Zone 14</span>
          </button>
          <div className="h-6 w-[1px] bg-[#333]" />
          <span className="text-sm text-gray-400 font-medium truncate max-w-[200px]">{project.name}</span>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-1">
             <button onClick={undo} className="p-2 hover:bg-[#222] rounded text-gray-300 hover:text-white transition-colors" title="Undo (Ctrl+Z)"><Undo2 className="w-5 h-5" /></button>
            <button onClick={redo} className="p-2 hover:bg-[#222] rounded text-gray-300 hover:text-white transition-colors" title="Redo (Ctrl+Y)"><Redo2 className="w-5 h-5" /></button>
            <div className="h-4 w-[1px] bg-[#333] mx-2" />
            <button onClick={clearAll} className="p-2 hover:bg-red-900/30 rounded text-gray-300 hover:text-red-400 transition-colors" title="Clear All (Del)"><Trash2 className="w-5 h-5" /></button>
        </div>

        <div className="flex-1" />

        {/* Right: Colors */}
        <div className="flex items-center gap-6">
            <div className="flex items-center gap-2">
                {colors.map((color) => (
                <button
                    key={color.id}
                    onClick={() => setActiveColorId(color.id)}
                    onContextMenu={(e) => handleColorRightClick(e, color.id)}
                    className={`w-6 h-6 rounded-full border-2 transition-transform hover:scale-110 ${activeColorId === color.id ? 'border-white scale-125' : 'border-transparent ring-1 ring-white/10'}`}
                    style={{ backgroundColor: color.value }}
                    title="Left-click to select, Right-click to edit"
                />
                ))}
            </div>
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden relative">
        {/* Sidebar Container */}
        <div className="flex h-full shrink-0 z-30 relative">
            <div className="w-16 bg-[#111] border-r border-[#222] flex flex-col justify-between py-4 z-40 overflow-y-auto no-scrollbar">
                {/* Tools */}
                <div className="flex flex-col items-center gap-2">
                    {[
                    { id: 'pen', icon: Pen, label: 'Freehand Pen' },
                    { id: 'line', icon: Minus, label: 'Line' },
                    { id: 'arrow', icon: MoveUpRight, label: 'Arrow' },
                    { id: 'curved-arrow', icon: CornerUpRight, label: 'Curved Arrow' },
                    { id: 'circle', icon: Circle, label: 'Telestration Ring' },
                    { id: 'connected-circle', icon: GitCommitVertical, label: 'Chain' },
                    { id: 'spotlight', icon: Flashlight, label: 'Spotlight' },
                    { id: 'lens', icon: ZoomIn, label: 'Zoom Lens' },
                    { id: 'player-move', icon: User, label: 'Player Dragger' },
                    { id: 'polygon', icon: Hexagon, label: 'Polygon' },
                    { id: 'masking', icon: Layers, label: 'Masking / Green Screen' },
                    ].map((item) => (
                        <div key={item.id} className="relative group w-full flex justify-center">
                            <button
                                onClick={() => {
                                    if (item.id === 'masking') {
                                        setTool(tool === 'masking' ? null : 'masking');
                                    } else {
                                        setTool(tool === item.id ? null : item.id as ToolType);
                                    }
                                }}
                                className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all ${
                                tool === item.id 
                                    ? 'bg-blue-600/20 text-blue-400 ring-2 ring-blue-500/50' 
                                    : 'text-gray-400 hover:bg-[#222] hover:text-white'
                                }`}
                            >
                                <item.icon className={`w-5 h-5 ${tool === item.id ? 'stroke-[2.5px]' : ''}`} />
                            </button>
                             <div className="absolute left-full ml-3 px-3 py-1.5 bg-gray-800 text-white text-xs font-medium rounded-md opacity-0 group-hover:opacity-100 group-hover:scale-100 scale-95 pointer-events-none transition-all duration-200 transform translate-x-[-10px] group-hover:translate-x-0 whitespace-nowrap z-50 shadow-xl border border-gray-700 flex items-center origin-left">
                                {item.label}
                                <div className="absolute right-full top-1/2 -translate-y-1/2 -mr-[1px] border-8 border-transparent border-r-gray-800"></div>
                            </div>
                        </div>
                    ))}
                </div>
                 <div className="flex flex-col items-center gap-2 pt-4 border-t border-[#222]">
                    <div className="relative group w-full flex justify-center">
                        <button onClick={() => setTool(null)} className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all ${tool === null ? 'bg-blue-600/20 text-blue-400 ring-2 ring-blue-500/50' : 'text-gray-400 hover:bg-[#222] hover:text-white'}`}>
                            <Snowflake className="w-5 h-5" />
                        </button>
                    </div>
                </div>
            </div>

            {/* Properties Panel */}
            <div className="w-[210px] bg-[#161616] border-r border-[#222] overflow-hidden flex flex-col relative z-30 shrink-0">
                <div className="h-full overflow-y-auto p-3">
                    {renderPropertiesPanel()}
                </div>
            </div>
        </div>

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col min-w-0 bg-[#0a0a0a]">
            {/* Canvas Container */}
            <div ref={containerRef} className="flex-1 relative flex items-center justify-center overflow-hidden bg-black transition-all">
                <video
                    ref={videoRef}
                    src={videoUrl}
                    className="absolute max-w-none max-h-none"
                    style={{ 
                    width: containerRef.current ? '100%' : 'auto',
                    height: '100%',
                    objectFit: 'contain'
                    }}
                    onTimeUpdate={handleTimeUpdate}
                    onLoadedMetadata={handleLoadedMetadata}
                    onSeeked={() => {
                        if (!isPlaying && maskSettings.enabled) {
                            computeMaskingLayers();
                        }
                    }}
                    onEnded={() => setIsPlaying(false)}
                    disablePictureInPicture
                    controls={false}
                />
                <canvas
                    ref={canvasRef}
                    className={`absolute inset-0 z-10 touch-none ${tool === 'masking' ? 'cursor-default' : (tool ? 'cursor-crosshair' : 'cursor-default')}`}
                    onMouseDown={startDrawing}
                    onMouseMove={drawPreview}
                    onMouseUp={finishDrawing}
                    onMouseLeave={() => { setIsDrawing(false); mousePosRef.current = null; }}
                    onDoubleClick={handleDoubleClick}
                    onContextMenu={handleContextMenu}
                    onClick={handleCanvasClick}
                />

                {/* Freeze Frame Active Indicator removed per user request */}
            </div>

            {/* TWO LAYER PLAYBAR */}
            <div className={`flex flex-col bg-[#111] border-t border-[#222] relative z-20 shrink-0 transition-all duration-300 ease-[cubic-bezier(0.25,0.1,0.25,1)] ${isTimelineExpanded ? 'h-[320px]' : 'h-auto'}`}>
                
                {/* Layer 1: Timeline Content */}
                {isTimelineExpanded ? (
                    // EXPANDED MULTI-LAYER TIMELINE
                    <div className="flex-1 flex min-h-0 relative group/timeline">
                         {/* Scrollable Timeline Area */}
                         <div 
                            ref={timelineContainerRef}
                            className="flex-1 relative overflow-auto bg-[#0e0e0e]"
                         >
                            <div style={{ width: `${timelineZoom * 100}%`, minWidth: '100%', minHeight: '100%' }} className="relative flex flex-col">
                                
                                {/* Time Ruler (Top) */}
                                <div className="h-8 border-b border-[#222] bg-[#161616] sticky top-0 w-full shrink-0 z-30 hover:brightness-110">
                                     {/* Ticks logic */}
                                     <div className="absolute inset-0 flex justify-between px-2 opacity-50 pointer-events-none">
                                         {[...Array(Math.floor(20 * timelineZoom))].map((_, i) => (
                                             <div key={i} className="flex flex-col items-center justify-end h-full pb-1 gap-1">
                                                 <div className="w-[1px] h-2 bg-gray-600" />
                                                 <span className="text-[9px] text-gray-500 font-mono">
                                                    {formatTime((duration / (20 * timelineZoom)) * i)}
                                                 </span>
                                             </div>
                                         ))}
                                     </div>
                                     <input type="range" min="0" max={duration || 100} step="0.01" value={currentTime} onChange={handleSeek} onContextMenu={handleTimelineContextMenu} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-50 focus:outline-none" />
                                </div>

                                {/* Dynamic Tracks Area */}
                                <div className="flex-1 relative w-full pb-8" onContextMenu={handleTimelineContextMenu}>
                                     {/* Grid Lines */}
                                    <div className="absolute inset-0 flex justify-between px-2 opacity-10 pointer-events-none z-0">
                                         {[...Array(Math.floor(40 * timelineZoom))].map((_, i) => <div key={i} className="w-[1px] h-full bg-white/5" />)}
                                    </div>

                                     {/* Playhead (Spanning all tracks) */}
                                     <div 
                                        className="absolute top-0 bottom-0 w-0.5 bg-red-500 z-50 pointer-events-none"
                                        style={{ left: `${(currentTime / (duration || 1)) * 100}%` }}
                                     >
                                        <div className="absolute -top-1 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent border-t-[8px] border-t-red-500" />
                                        <div className="w-full h-full shadow-[0_0_10px_rgba(239,68,68,0.5)]" />
                                     </div>

                                     {/* Dynamic Lanes */}
                                     <div className="absolute top-0 left-0 right-0 py-2 space-y-1">
                                         {timelineLanes.map((lane, laneIndex) => (
                                             <div key={laneIndex} className="relative h-8 w-full z-10">
                                                 {lane.map(evt => {
                                                      const tag = tags.find(t => t.id === evt.tagId);
                                                      const startPct = (evt.startTime / (duration || 1)) * 100;
                                                      const widthPct = ((evt.endTime - evt.startTime) / (duration || 1)) * 100;
                                                      const isSelected = selectedEventIds.has(evt.id);
                                                      const isRecording = evt.id === 'RECORDING_PSEUDO';
                                                      
                                                      return (
                                                          <div
                                                              key={evt.id}
                                                              style={{ 
                                                                  left: `${startPct}%`,
                                                                  width: `${Math.max(widthPct, 0.1)}%`,
                                                                  backgroundColor: isSelected ? '#fff' : fadeColor(tag?.color || '#888', 0.6),
                                                                  borderColor: tag?.color || '#888',
                                                                  borderWidth: '1px',
                                                                  borderStyle: 'solid'
                                                              }}
                                                              className={`absolute top-0 bottom-0 rounded-sm cursor-pointer transition-all flex items-center justify-center overflow-hidden
                                                                ${isSelected ? 'z-40 opacity-100 ring-2 ring-white/50' : 'opacity-90 hover:brightness-125 hover:z-50'}
                                                                ${isRecording ? 'animate-pulse border-r-4 border-r-white' : ''}
                                                              `}
                                                              onClick={(e) => !isRecording && handleEventClick(e, evt.id, evt.startTime)}
                                                              onContextMenu={(e) => !isRecording && handleEventContextMenu(e, evt.id)}
                                                          >
                                                               {widthPct > 1 && (
                                                                   <span className="text-[9px] font-bold text-white truncate px-1 shadow-sm drop-shadow-md select-none">
                                                                       {tag?.name} {isRecording && '(REC)'}
                                                                   </span>
                                                               )}
                                                          </div>
                                                      );
                                                 })}
                                             </div>
                                         ))}
                                     </div>

                                     {/* Markers Row (Overlay) */}
                                     <div className="absolute top-0 w-full h-full z-40 pointer-events-none">
                                        {markers.map(marker => (
                                            <div key={marker.id} style={{ left: `${(marker.time / (duration || 1)) * 100}%` }} className="absolute top-0 bottom-0 w-[1px] bg-white/30 pointer-events-none">
                                                <div className="absolute top-0 -ml-2 pointer-events-auto cursor-pointer" onClick={(e) => { e.stopPropagation(); jumpToMarker(marker.time); }}>
                                                    <div className="w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-t-[6px]" style={{ borderTopColor: marker.color }} />
                                                </div>
                                            </div>
                                        ))}
                                     </div>
                                </div>
                            </div>
                         </div>
                    </div>
                ) : (
                    // COLLAPSED SIMPLE TIMELINE
                    <div className="h-14 relative w-full group/timeline bg-[#0e0e0e] border-b border-[#222] overflow-x-auto overflow-y-hidden" ref={timelineContainerRef}>
                        {/* Event Trimmer Overlay (If event selected) */}
                        <AnimatePresence>
                            {selectedEventIds.size === 1 && (
                                <EventPlaybar 
                                    event={tagEvents.find(e => e.id === Array.from(selectedEventIds)[0])!}
                                    tag={tags.find(t => t.id === tagEvents.find(e => e.id === Array.from(selectedEventIds)[0])?.tagId)}
                                    videoDuration={duration}
                                    videoRef={videoRef}
                                    onUpdate={handleEventUpdate}
                                    onClose={() => setSelectedEventIds(new Set())}
                                />
                            )}
                        </AnimatePresence>

                        {/* Standard Timeline (Hidden if trimming) */}
                        {selectedEventIds.size !== 1 && (
                            <div className="relative h-full" style={{ width: `${timelineZoom * 100}%` }}>
                                {/* Live Recording Overlay */}
                                {isTaggingMode && activeRecording && (
                                    <div 
                                        style={{
                                            left: `${(activeRecording.startTime / (duration || 1)) * 100}%`,
                                            width: `${((currentTime - activeRecording.startTime) / (duration || 1)) * 100}%`,
                                            backgroundColor: tags.find(t => t.id === activeRecording.tagId)?.color || 'red'
                                        }}
                                        className="absolute top-0 bottom-0 opacity-30 z-0 pointer-events-none animate-pulse"
                                    />
                                )}

                                {/* Ticks/Grid */}
                                <div className="absolute inset-0 flex justify-between opacity-10 pointer-events-none">
                                    {[...Array(20)].map((_, i) => <div key={i} className="w-[1px] h-full bg-white" />)}
                                </div>

                                {/* Playhead */}
                                <div 
                                    className="absolute top-0 bottom-0 w-0.5 bg-red-500 z-50 pointer-events-none shadow-[0_0_10px_rgba(239,68,68,0.8)]"
                                    style={{ left: `${(currentTime / (duration || 1)) * 100}%` }}
                                >
                                    <div className="absolute -top-1 left-1/2 -translate-x-1/2 w-3 h-3 bg-red-500 rounded-full shadow-sm" />
                                </div>

                                {/* Events Layer */}
                                <div className="absolute top-1/2 -translate-y-1/2 left-0 w-full h-6 pointer-events-none z-10">
                                    {tagEvents.filter(e => filterTagId ? e.tagId === filterTagId : true).map(evt => {
                                        const tag = tags.find(t => t.id === evt.tagId);
                                        const startPct = (evt.startTime / (duration || 1)) * 100;
                                        const widthPct = ((evt.endTime - evt.startTime) / (duration || 1)) * 100;
                                        const isSelected = selectedEventIds.has(evt.id);

                                        return (
                                            <div
                                                key={evt.id}
                                                style={{ 
                                                    left: `${startPct}%`,
                                                    width: `${Math.max(widthPct, 0.4)}%`,
                                                    backgroundColor: tag?.color || '#fff'
                                                }}
                                                className={`absolute top-0 bottom-0 cursor-pointer pointer-events-auto transition-all duration-200 ease-out group/tagevent rounded-sm
                                                    ${isSelected ? 'ring-2 ring-white z-40 opacity-100 scale-y-125 brightness-110' : 'opacity-80 hover:opacity-100 hover:scale-y-150 hover:brightness-125 hover:z-50 hover:shadow-lg'}
                                                `}
                                                onClick={(e) => handleEventClick(e, evt.id, evt.startTime)}
                                                onContextMenu={(e) => handleEventContextMenu(e, evt.id)}
                                            >
                                                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-0.5 bg-black/90 text-white text-[9px] rounded whitespace-nowrap opacity-0 group-hover:tagevent:opacity-100 pointer-events-none transition-opacity border border-[#333] z-50">
                                                    {tag?.name} ({ (evt.endTime - evt.startTime).toFixed(1) }s)
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>

                                <div className="absolute top-0 bottom-0 left-0 w-full pointer-events-none z-30">
                                    {freezeFrames.map(ff => (
                                        <div key={ff.id} style={{ left: `${(ff.timestamp / (duration || 1)) * 100}%` }} className="absolute top-0 bottom-0 w-0.5 bg-blue-500 group/ffmarker">
                                            <div className="absolute -top-1.5 left-1/2 -translate-x-1/2"><Snowflake className="w-3 h-3 text-blue-400 fill-blue-900" /></div>
                                        </div>
                                    ))}
                                </div>
                                <div className="absolute top-1/2 -translate-y-1/2 left-0 w-full h-8 pointer-events-none z-40">
                                    {markers.map(marker => (
                                        <div key={marker.id} style={{ left: `${(marker.time / (duration || 1)) * 100}%`, backgroundColor: marker.color }} className="absolute top-0 bottom-0 w-0.5 pointer-events-auto hover:w-1 transition-all cursor-pointer group/marker" onClick={(e) => { e.stopPropagation(); jumpToMarker(marker.time); }} onContextMenu={(e) => handleMarkerContextMenu(e, marker)}>
                                            <div className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full" style={{backgroundColor: marker.color}} />
                                        </div>
                                    ))}
                                </div>

                                <input type="range" min="0" max={duration || 100} step="0.01" value={currentTime} onChange={handleSeek} onContextMenu={handleTimelineContextMenu} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-0" />
                            </div>
                        )}
                    </div>
                )}

                {/* Layer 2: Controls */}
                <div className="h-12 flex items-center gap-6 px-6 bg-[#111] shrink-0 border-t border-[#222]">
                    {/* Playback Controls */}
                    <div className="flex items-center gap-2">
                        <button onClick={jumpPrevEvent} className="p-1.5 hover:bg-[#222] rounded-full text-white"><SkipBack className="w-4 h-4" /></button>
                        <button onClick={() => { if(videoRef.current) handleManualSeek(videoRef.current.currentTime - 5); }} className="p-1.5 hover:bg-[#222] rounded-full text-white"><RotateCcw className="w-4 h-4" /></button>
                        <button onClick={togglePlay} className="p-2 bg-white text-black rounded-full hover:bg-gray-200 transition-colors mx-1">
                            {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
                        </button>
                        <button onClick={() => { if(videoRef.current) handleManualSeek(videoRef.current.currentTime + 5); }} className="p-1.5 hover:bg-[#222] rounded-full text-white"><RotateCw className="w-4 h-4" /></button>
                        <button onClick={jumpNextEvent} className="p-1.5 hover:bg-[#222] rounded-full text-white"><SkipForward className="w-4 h-4" /></button>
                    </div>

                    <div className="flex flex-col items-center text-[10px] text-gray-400 font-mono w-20">
                        <span className="text-white font-bold">{formatTime(currentTime)}</span>
                        <span>/ {formatTime(duration)}</span>
                    </div>

                    <div className="w-[1px] h-6 bg-[#333]" />

                    {/* Zoom & Speed */}
                    <div className="flex items-center gap-4">
                        <div className="flex items-center gap-1">
                            <button onClick={handleZoomOut} disabled={timelineZoom <= 1} className="p-1.5 hover:bg-[#222] rounded-full text-gray-300 disabled:opacity-50"><ZoomOut className="w-4 h-4" /></button>
                            <span className="text-xs font-mono w-8 text-center text-gray-500">{Math.round(timelineZoom * 100)}%</span>
                            <button onClick={handleZoomIn} disabled={timelineZoom >= 20} className="p-1.5 hover:bg-[#222] rounded-full text-gray-300 disabled:opacity-50"><ZoomIn className="w-4 h-4" /></button>
                        </div>
                        
                        <div className="flex items-center gap-2 bg-[#1a1a1a] rounded-full px-2 py-1 border border-[#333]">
                            <span className="text-[10px] text-gray-400">Speed</span>
                            <input 
                                type="range" min="0.1" max="4.0" step="0.1" value={playbackRate} 
                                onChange={(e) => setPlaybackRate(parseFloat(e.target.value))} 
                                className="w-16 h-1 bg-[#333] rounded-full appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-2.5 [&::-webkit-slider-thumb]:h-2.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-blue-500"
                            />
                            <span className="text-[10px] font-mono w-6">{playbackRate.toFixed(1)}x</span>
                        </div>
                    </div>

                    <div className="flex-1" />

                    {/* Expand Timeline Button */}
                    <button 
                        onClick={() => setIsTimelineExpanded(!isTimelineExpanded)} 
                        className={`p-1.5 rounded-lg transition-colors flex items-center gap-2 text-xs font-bold mr-4 ${isTimelineExpanded ? 'bg-blue-600 text-white' : 'hover:bg-[#222] text-gray-400'}`}
                        title={isTimelineExpanded ? "Collapse Timeline" : "Expand Timeline"}
                    >
                        {isTimelineExpanded ? <ChevronsDown className="w-4 h-4" /> : <ChevronsUp className="w-4 h-4" />}
                        <span>Timeline</span>
                    </button>

                    <div className="w-[1px] h-6 bg-[#333] mr-4" />

                    {/* Volume */}
                    <div className="flex items-center gap-2 group relative w-24">
                        <button onClick={toggleMute} className="p-1.5 hover:bg-[#222] rounded-full text-gray-300">
                            {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                        </button>
                        <div className="flex-1">
                            <input
                                type="range" min="0" max="1" step="0.05" value={isMuted ? 0 : volume}
                                onChange={(e) => { setVolume(parseFloat(e.target.value)); if (isMuted && parseFloat(e.target.value) > 0) setIsMuted(false); }}
                                className="w-full h-1 bg-[#333] rounded-full appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-2.5 [&::-webkit-slider-thumb]:h-2.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-gray-400 group-hover:[&::-webkit-slider-thumb]:bg-blue-500"
                            />
                        </div>
                    </div>
                </div>
            </div>
        </div>

        {/* --- RIGHT SIDEBAR --- */}
        <div ref={sidebarRef} className="flex flex-col bg-[#111] border-l border-[#222] z-30 shrink-0 relative" style={{ width: sidebarWidth }}>
             <div className="absolute top-0 bottom-0 -left-1 w-2 cursor-ew-resize hover:bg-blue-500/50 transition-colors z-50" onMouseDown={() => setIsResizingSidebar(true)} />
             
             {/* Tagging Header */}
             <div className="p-4 border-b border-[#222] flex items-center justify-between shrink-0">
                 <div className="flex items-center gap-2"><Tags className="w-4 h-4 text-blue-400" /><h3 className="text-sm font-semibold text-white">Event Tagging</h3></div>
                 <div className="flex items-center gap-2">
                     <span className={`text-[10px] font-bold uppercase tracking-wider ${isTaggingMode ? 'text-red-500 animate-pulse' : 'text-gray-500'}`}>{isTaggingMode ? 'REC' : 'OFF'}</span>
                     <button onClick={() => { setIsTaggingMode(!isTaggingMode); setActiveRecording(null); }} className={`w-10 h-5 rounded-full relative transition-colors ${isTaggingMode ? 'bg-red-500' : 'bg-gray-700'}`}>
                        <motion.div className="w-3 h-3 bg-white rounded-full absolute top-1" animate={{ left: isTaggingMode ? 'calc(100% - 16px)' : '4px' }} />
                     </button>
                     <button className="p-1 text-gray-400 hover:text-white" onClick={() => setTagSettingsOpen(true)} title="Code Window"><Settings2 className="w-4 h-4" /></button>
                 </div>
             </div>

             {/* Tags Grid */}
             <div className="p-4 overflow-y-auto border-b border-[#222]" style={{ height: `${eventSectionHeight}%` }}>
                <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))' }}>
                     {tags.map(tag => {
                         const isActive = activeRecording?.tagId === tag.id;
                         const count = tagEvents.filter(e => e.tagId === tag.id).length;
                         const isFiltered = filterTagId === tag.id;
                         return (
                             <button key={tag.id} onClick={() => handleTagClick(tag.id)} className={`relative h-12 rounded-lg border flex items-center justify-between px-3 transition-all overflow-hidden group ${isTaggingMode ? (isActive ? 'border-transparent bg-gray-800 scale-95 ring-2' : 'border-[#333] bg-[#161616] hover:bg-[#222]') : (isFiltered ? 'border-transparent bg-[#222] ring-1 ring-white' : 'border-[#333] bg-[#161616] hover:bg-[#222]')}`} style={{ borderColor: (isActive || isFiltered) ? tag.color : undefined, boxShadow: isActive ? `0 0 15px ${fadeColor(tag.color, 0.2)}` : undefined }}>
                                 <div className="absolute left-0 top-0 bottom-0 w-1" style={{ backgroundColor: tag.color }} />
                                 <span className="text-xs font-medium text-gray-200 truncate">{tag.name}</span>
                                 <div className="flex items-center gap-2">
                                    <div className="flex items-center justify-center w-5 h-5 bg-[#333] rounded text-[10px] font-bold text-gray-400 group-hover:text-white border border-[#444]">{tag.shortcut}</div>
                                    {!isTaggingMode && <span className="text-[10px] text-gray-600 font-mono">{count}</span>}
                                 </div>
                                 {isActive && <div className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />}
                                 {isTaggingMode && tag.leadLagEnabled && <div className="absolute bottom-1 right-1 opacity-50"><Zap className="w-2.5 h-2.5 text-yellow-500 fill-yellow-500" /></div>}
                             </button>
                         );
                     })}
                 </div>
             </div>

             <div className="h-2 bg-[#111] border-b border-[#222] cursor-ns-resize hover:bg-blue-500/50 transition-colors z-40" onMouseDown={() => setIsResizingSection(true)} />

             {/* Playlists Header */}
             <div className="p-4 border-b border-[#222] flex items-center justify-between shrink-0">
                 <div className="flex items-center gap-2"><ListPlus className="w-4 h-4 text-emerald-400" /><h3 className="text-sm font-semibold text-white">Playlists</h3></div>
                 <div className="flex items-center gap-1">
                     <button onClick={() => setPlaylistModal({ isOpen: true, mode: 'create', tempName: '' })} className="p-1 text-gray-400 hover:text-white" title="New Playlist"><FolderPlus className="w-4 h-4" /></button>
                 </div>
             </div>

             <div className="flex-1 overflow-y-auto flex flex-col min-h-0">
                 <div className="px-2 pt-2 pb-2 space-y-1 shrink-0 max-h-[150px] overflow-y-auto">
                     {playlists.map(pl => (
                         <div key={pl.id} className="group relative">
                             <button onClick={() => setActivePlaylistId(pl.id)} className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors pr-8 ${activePlaylistId === pl.id ? 'bg-[#222] text-white' : 'text-gray-400 hover:text-gray-200 hover:bg-[#1a1a1a]'}`}>
                                 <Folder className={`w-4 h-4 ${activePlaylistId === pl.id ? 'text-blue-400 fill-blue-400/20' : ''}`} />
                                 <span className="flex-1 text-left truncate">{pl.name}</span>
                                 <span className="text-xs text-gray-600">{pl.events.length}</span>
                             </button>
                             <div className="absolute right-1 top-1/2 -translate-y-1/2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity bg-[#222] rounded p-0.5">
                                 <button onClick={(e) => { e.stopPropagation(); setPlaylistModal({ isOpen: true, mode: 'edit', playlistId: pl.id, tempName: pl.name }); }} className="p-1 hover:bg-[#333] rounded text-gray-400 hover:text-white"><Pencil className="w-3 h-3" /></button>
                                 <button onClick={(e) => { e.stopPropagation(); setPlaylistDeleteId(pl.id); }} className="p-1 hover:bg-red-900/30 rounded text-gray-400 hover:text-red-400"><Trash className="w-3 h-3" /></button>
                             </div>
                         </div>
                     ))}
                 </div>
                 <div className="border-t border-[#222] p-2 bg-[#141414] shrink-0 flex items-center justify-between">
                     <div className="flex items-center gap-2 overflow-hidden"><Folder className="w-3 h-3 text-blue-500" /><h4 className="text-[11px] font-bold text-gray-300 truncate max-w-[120px]">{playlists.find(p => p.id === activePlaylistId)?.name}</h4></div>
                     <div className="flex items-center gap-1">
                         {autoplay.active && autoplay.playlistId === activePlaylistId ? (
                             <button onClick={() => setAutoplay({ active: false, playlistId: null, eventIndex: -1 })} className="flex items-center gap-1 px-2 py-1 bg-red-500/20 text-red-400 hover:bg-red-500/30 rounded text-[10px] font-bold"><StopCircle className="w-3 h-3" /> Stop</button>
                         ) : (
                             <button onClick={() => startPlaylistAutoplay(activePlaylistId)} disabled={!playlists.find(p => p.id === activePlaylistId)?.events.length} className="flex items-center gap-1 px-2 py-1 bg-blue-500/20 text-blue-400 hover:bg-blue-500/30 rounded text-[10px] font-bold disabled:opacity-50"><PlayCircle className="w-3 h-3" /> Play All</button>
                         )}
                     </div>
                 </div>
                 <div className="flex-1 overflow-y-auto p-2 space-y-1 bg-[#0a0a0a]">
                     {playlists.find(p => p.id === activePlaylistId)?.events.map((evt, i) => {
                         const tag = tags.find(t => t.id === evt.tagId);
                         const isPlayingEvent = autoplay.active && autoplay.playlistId === activePlaylistId && autoplay.eventIndex === i;
                         return (
                             <div key={i} draggable onDragStart={(e) => { e.dataTransfer.setData('text/plain', i.toString()); e.dataTransfer.effectAllowed = 'move'; setDraggingEventIndex(i); }} onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }} onDrop={(e) => { e.preventDefault(); const fromIndex = parseInt(e.dataTransfer.getData('text/plain')); if (fromIndex !== i) { reorderPlaylistEvents(activePlaylistId, fromIndex, i); } setDraggingEventIndex(null); }} onClick={(e) => handleEventClick(e, evt.id, evt.startTime)} className={`flex flex-col gap-1 p-2 rounded border border-transparent group transition-all ${isPlayingEvent ? 'bg-[#1a1a1a] border-blue-500/50' : (selectedEventIds.has(evt.id) ? 'bg-[#1a1a1a] border-blue-500/30' : 'bg-[#161616] hover:bg-[#222] hover:border-[#333]')} ${draggingEventIndex === i ? 'opacity-50 dashed border-gray-500' : ''}`}>
                                 <div className="flex items-center gap-2">
                                    <div className="cursor-grab text-gray-600 hover:text-gray-400"><GripVertical className="w-3 h-3" /></div>
                                    <div className="w-1 h-3 rounded-full shrink-0" style={{ backgroundColor: tag?.color }} />
                                    <div className="flex-1 min-w-0"><div className="text-xs font-medium text-gray-300 truncate">{tag?.name}</div></div>
                                    <div className="text-[10px] text-gray-500 font-mono">{new Date(evt.startTime * 1000).toISOString().substr(14, 5)}</div>
                                    <div className="flex items-center opacity-0 group-hover:opacity-100 transition-opacity">
                                        <button onClick={(e) => { e.stopPropagation(); jumpToMarker(evt.startTime); }} className="p-1.5 text-gray-400 hover:text-white"><Play className="w-3 h-3" /></button>
                                        <button onClick={(e) => { e.stopPropagation(); removeEventFromPlaylist(activePlaylistId, i); }} className="p-1.5 text-gray-400 hover:text-red-400"><X className="w-3 h-3" /></button>
                                    </div>
                                 </div>
                                 {evt.notes && (<div className="flex items-start gap-1 text-[10px] text-gray-400 pl-6 border-l-2 border-[#333] ml-1"><MessageSquare className="w-2.5 h-2.5 mt-0.5 shrink-0" /><span className="italic line-clamp-2">{evt.notes}</span></div>)}
                             </div>
                         );
                     })}
                 </div>
             </div>
             <div className="p-3 border-t border-[#222] flex gap-2 shrink-0 bg-[#111]">
                 <button id="save-playlist-btn" onClick={addSelectedToPlaylist} className="flex-1 bg-[#222] hover:bg-[#333] text-white text-xs font-bold py-2 rounded flex items-center justify-center gap-2 transition-colors border border-[#333]"><Save className="w-3 h-3" /> Add Selection (Ctrl+S)</button>
             </div>
        </div>
      </div>
      
       <AnimatePresence>
         {tagSettingsOpen && (
             <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm">
                 <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }} className="bg-[#1a1a1a] border border-[#333] rounded-xl w-[700px] shadow-2xl flex flex-col max-h-[85vh]">
                     <div className="p-4 border-b border-[#333] flex items-center justify-between">
                         <div className="flex items-center gap-2">
                             <Code className="w-5 h-5 text-blue-500" />
                             <h3 className="font-semibold text-white">Code Window</h3>
                         </div>
                         <button onClick={() => setTagSettingsOpen(false)} className="text-gray-400 hover:text-white"><X className="w-5 h-5" /></button>
                     </div>
                     <div className="p-4 bg-[#111] border-b border-[#333] grid grid-cols-12 gap-2 text-xs font-bold text-gray-500 uppercase tracking-wider">
                         <div className="col-span-1 text-center">Color</div>
                         <div className="col-span-3">Name</div>
                         <div className="col-span-1 text-center">Hotkey</div>
                         <div className="col-span-5 text-center">Lead / Lag (Quick Code)</div>
                         <div className="col-span-2 text-right">Actions</div>
                     </div>
                     <div className="overflow-y-auto flex-1 p-2 space-y-1">
                         {tags.map(tag => {
                             const isEditing = editingTagId === tag.id;
                             return (
                                 <div key={tag.id} className={`grid grid-cols-12 gap-2 items-center p-3 rounded-lg border transition-colors ${isEditing ? 'bg-[#1e1e1e] border-blue-500/50' : 'bg-[#161616] border-[#333] hover:border-gray-600'}`}>
                                     {isEditing ? (
                                         <>
                                             <div className="col-span-1 flex justify-center">
                                                <input type="color" value={tempTag.color || tag.color} onChange={e => setTempTag({...tempTag, color: e.target.value})} className="w-6 h-6 rounded cursor-pointer bg-transparent border-0 p-0" />
                                             </div>
                                             <div className="col-span-3">
                                                <input type="text" value={tempTag.name !== undefined ? tempTag.name : tag.name} onChange={e => setTempTag({...tempTag, name: e.target.value})} className="w-full bg-[#111] border border-[#444] rounded px-2 py-1 text-sm text-white focus:border-blue-500 outline-none" placeholder="Tag Name" />
                                             </div>
                                             <div className="col-span-1 flex justify-center">
                                                <input type="text" maxLength={1} value={tempTag.shortcut !== undefined ? tempTag.shortcut : tag.shortcut} onChange={e => setTempTag({...tempTag, shortcut: e.target.value.toUpperCase()})} className="w-8 text-center bg-[#111] border border-[#444] rounded px-1 py-1 text-sm text-white focus:border-blue-500 outline-none font-mono" />
                                             </div>
                                             <div className="col-span-5 flex items-center justify-center gap-4">
                                                 <label className="flex items-center gap-2 cursor-pointer">
                                                     <input type="checkbox" checked={tempTag.leadLagEnabled ?? tag.leadLagEnabled} onChange={(e) => setTempTag({...tempTag, leadLagEnabled: e.target.checked})} className="rounded bg-[#333] border-gray-600 text-blue-600 focus:ring-0" />
                                                     <span className="text-xs text-gray-300">Quick</span>
                                                 </label>
                                                 {(tempTag.leadLagEnabled ?? tag.leadLagEnabled) && (
                                                     <div className="flex items-center gap-2">
                                                         <div className="flex items-center gap-1 bg-[#111] border border-[#333] rounded px-2 py-0.5">
                                                             <span className="text-[10px] text-gray-500">Pre</span>
                                                             <input type="number" min="0" max="60" value={tempTag.preTime ?? tag.preTime ?? 10} onChange={(e) => setTempTag({...tempTag, preTime: parseInt(e.target.value)})} className="w-8 bg-transparent text-right text-xs text-white outline-none font-mono" />
                                                             <span className="text-[10px] text-gray-500">s</span>
                                                         </div>
                                                         <div className="flex items-center gap-1 bg-[#111] border border-[#333] rounded px-2 py-0.5">
                                                             <span className="text-[10px] text-gray-500">Post</span>
                                                             <input type="number" min="0" max="60" value={tempTag.postTime ?? tag.postTime ?? 10} onChange={(e) => setTempTag({...tempTag, postTime: parseInt(e.target.value)})} className="w-8 bg-transparent text-right text-xs text-white outline-none font-mono" />
                                                             <span className="text-[10px] text-gray-500">s</span>
                                                         </div>
                                                     </div>
                                                 )}
                                             </div>
                                             <div className="col-span-2 flex justify-end gap-1">
                                                <button onClick={() => { 
                                                    const newShortcut = tempTag.shortcut !== undefined ? tempTag.shortcut : tag.shortcut;
                                                    const isDuplicate = tags.some(t => t.id !== tag.id && t.shortcut.toUpperCase() === newShortcut?.toUpperCase());
                                                    if (isDuplicate) {
                                                        alert(`Hotkey "${newShortcut}" is already in use by another tag.`);
                                                        return;
                                                    }
                                                    setTags(prev => prev.map(t => t.id === tag.id ? { ...t, ...tempTag } as Tag : t)); 
                                                    setEditingTagId(null); 
                                                    setTempTag({}); 
                                                }} className="p-1.5 bg-green-600 hover:bg-green-500 text-white rounded transition-colors"><Check className="w-4 h-4" /></button>
                                                <button onClick={() => { setEditingTagId(null); setTempTag({}); }} className="p-1.5 bg-[#333] hover:bg-[#444] text-white rounded transition-colors"><X className="w-4 h-4" /></button>
                                             </div>
                                         </>
                                     ) : (
                                         <>
                                             <div className="col-span-1 flex justify-center">
                                                 <div className="w-5 h-5 rounded-full border border-white/20 shadow-sm" style={{backgroundColor: tag.color}} />
                                             </div>
                                             <div className="col-span-3 font-medium text-sm text-gray-200 truncate">{tag.name}</div>
                                             <div className="col-span-1 flex justify-center">
                                                 <span className="w-6 h-6 flex items-center justify-center text-xs font-mono font-bold bg-[#222] border border-[#333] rounded text-gray-400">{tag.shortcut}</span>
                                             </div>
                                             <div className="col-span-5 flex justify-center">
                                                 {tag.leadLagEnabled ? (
                                                     <div className="flex items-center gap-2 px-2 py-1 bg-blue-900/20 border border-blue-500/30 rounded text-blue-400">
                                                         <Zap className="w-3 h-3 fill-blue-500/50" />
                                                         <span className="text-xs font-mono">-{tag.preTime || 10}s / +{tag.postTime || 10}s</span>
                                                     </div>
                                                 ) : (
                                                     <span className="text-xs text-gray-600 font-medium px-2 py-1 rounded bg-[#222]">Manual Mode</span>
                                                 )}
                                             </div>
                                             <div className="col-span-2 flex justify-end gap-1">
                                                 <button onClick={() => { setEditingTagId(tag.id); setTempTag({ name: tag.name, color: tag.color, shortcut: tag.shortcut, leadLagEnabled: tag.leadLagEnabled, preTime: tag.preTime, postTime: tag.postTime }); }} className="p-1.5 text-gray-400 hover:text-white hover:bg-[#333] rounded"><Edit2 className="w-4 h-4" /></button>
                                                 <button onClick={() => { if (confirm('Delete this tag?')) setTags(prev => prev.filter(t => t.id !== tag.id)); }} className="p-1.5 text-gray-400 hover:text-red-400 hover:bg-red-900/20 rounded"><Trash2 className="w-4 h-4" /></button>
                                             </div>
                                         </>
                                     )}
                                 </div>
                             );
                         })}
                     </div>
                     {!editingTagId && (
                         <div className="p-4 border-t border-[#333] bg-[#111] flex gap-3">
                            <button onClick={() => { const newId = Date.now().toString(); setTags(prev => [...prev, { id: newId, name: 'New Tag', color: '#ffffff', shortcut: '?', leadLagEnabled: false, preTime: 10, postTime: 10 }]); setEditingTagId(newId); setTempTag({ name: 'New Tag', color: '#ffffff', shortcut: '?', leadLagEnabled: false, preTime: 10, postTime: 10 }); }} className="flex-1 py-3 border border-dashed border-[#444] rounded-lg text-gray-500 hover:text-white hover:border-blue-500 hover:bg-blue-500/5 flex items-center justify-center gap-2 text-sm font-medium transition-all">
                                <Plus className="w-4 h-4" /> Add New Code
                            </button>
                            <div className="flex items-center gap-1 pl-3 border-l border-[#333]">
                                <input 
                                    type="file" 
                                    ref={fileInputRef}
                                    accept=".json"
                                    className="hidden"
                                    onChange={(e) => {
                                        const fileReader = new FileReader();
                                        if (e.target.files && e.target.files.length > 0) {
                                            fileReader.readAsText(e.target.files[0], "UTF-8");
                                            fileReader.onload = (event) => {
                                                try {
                                                    if (event.target?.result) {
                                                        const parsedTags = JSON.parse(event.target.result as string);
                                                        if (Array.isArray(parsedTags)) {
                                                            if (window.confirm("Importing will replace all current tags. Continue?")) {
                                                                setTags(parsedTags);
                                                            }
                                                        } else {
                                                            alert("Invalid JSON: Expected an array of tags.");
                                                        }
                                                    }
                                                } catch (error) {
                                                    alert("Error parsing JSON file.");
                                                }
                                                // Reset input so same file can be selected again if needed
                                                if (fileInputRef.current) fileInputRef.current.value = '';
                                            };
                                        }
                                    }}
                                />
                                <button 
                                    onClick={() => fileInputRef.current?.click()} 
                                    className="p-3 bg-[#222] hover:bg-[#333] rounded-lg text-gray-400 hover:text-white transition-colors" 
                                    title="Import Tags"
                                >
                                    <FileUp className="w-4 h-4" />
                                </button>
                                <button 
                                    onClick={() => {
                                        const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(tags, null, 2));
                                        const downloadAnchorNode = document.createElement('a');
                                        downloadAnchorNode.setAttribute("href", dataStr);
                                        downloadAnchorNode.setAttribute("download", "zone14_tags.json");
                                        document.body.appendChild(downloadAnchorNode);
                                        downloadAnchorNode.click();
                                        downloadAnchorNode.remove();
                                    }} 
                                    className="p-3 bg-[#222] hover:bg-[#333] rounded-lg text-gray-400 hover:text-white transition-colors" 
                                    title="Export Tags"
                                >
                                    <FileDown className="w-4 h-4" />
                                </button>
                            </div>
                         </div>
                     )}
                 </motion.div>
             </div>
         )}
       </AnimatePresence>

       <AnimatePresence>
        {playlistModal && (
            <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm">
                 <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className="bg-[#1a1a1a] border border-[#333] p-6 rounded-xl w-80 shadow-2xl flex flex-col gap-4">
                    <div className="flex items-center justify-between pb-2 border-b border-[#333]"><h4 className="text-sm font-semibold text-white">{playlistModal.mode === 'create' ? 'Create Playlist' : 'Rename Playlist'}</h4><button onClick={() => setPlaylistModal(null)} className="text-gray-500 hover:text-white"><X className="w-4 h-4" /></button></div>
                    <div className="space-y-1"><label className="text-[10px] text-gray-400 uppercase font-semibold">Name</label><input type="text" autoFocus placeholder="Playlist Name..." value={playlistModal.tempName} onChange={(e) => setPlaylistModal({...playlistModal, tempName: e.target.value})} onKeyDown={(e) => e.key === 'Enter' && savePlaylist()} className="w-full bg-[#111] border border-[#333] rounded px-2 py-2 text-sm text-white focus:outline-none focus:border-blue-500" /></div>
                    <div className="flex gap-2 pt-2"><button onClick={savePlaylist} className="flex-1 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded text-xs font-medium transition-colors">Save</button></div>
                 </motion.div>
            </div>
        )}
       </AnimatePresence>

        <AnimatePresence>
            {playlistDeleteId && (
                <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 backdrop-blur-sm">
                    <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }} className="bg-[#1a1a1a] border border-[#333] p-6 rounded-xl w-80 shadow-2xl text-center">
                        <div className="flex justify-center mb-4 text-red-500"><AlertTriangle className="w-8 h-8" /></div>
                        <h3 className="font-semibold text-white mb-2">Delete Playlist?</h3>
                        <div className="flex gap-3 justify-center"><button onClick={() => setPlaylistDeleteId(null)} className="px-4 py-2 text-sm text-gray-300 hover:text-white hover:bg-[#222] rounded-lg">Cancel</button><button onClick={confirmDeletePlaylist} className="px-4 py-2 text-sm bg-red-600 hover:bg-red-700 text-white rounded-lg font-medium">Delete</button></div>
                    </motion.div>
                </div>
            )}
        </AnimatePresence>

       {contextMenu && (
           <>
            <div className="fixed inset-0 z-[65] bg-transparent" onClick={() => setContextMenu(null)} />
            <div className="fixed z-[70] bg-[#1a1a1a] border border-[#333] rounded shadow-xl py-1 w-32" style={{ left: contextMenu.x, top: contextMenu.y }}>
               <button onClick={handleEditEvent} className="w-full text-left px-3 py-1.5 text-xs text-gray-300 hover:bg-[#333] hover:text-white flex items-center gap-2"><Edit2 className="w-3 h-3" /> Edit Event</button>
               <button onClick={handleDeleteEventRequest} className="w-full text-left px-3 py-1.5 text-xs text-red-400 hover:bg-red-900/30 hover:text-red-300 flex items-center gap-2"><Trash className="w-3 h-3" /> Delete Event</button>
           </div>
           </>
       )}

       <AnimatePresence>
            {editEventModal && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm">
                    <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className="bg-[#1a1a1a] border border-[#333] p-5 rounded-xl w-80 shadow-2xl flex flex-col gap-4">
                        <div className="flex items-center justify-between pb-2 border-b border-[#333]"><h4 className="text-sm font-semibold text-white">Edit Event</h4><button onClick={() => setEditEventModal(null)} className="text-gray-500 hover:text-white"><X className="w-4 h-4" /></button></div>
                        <div className="space-y-3">
                            <div className="space-y-1"><div className="flex justify-between"><label className="text-[10px] text-gray-400 uppercase font-semibold">Start Time</label><button onClick={() => setEditEventModal(prev => prev ? {...prev, startTime: currentTime} : null)} className="text-[10px] text-blue-400 hover:text-blue-300">Set to Current</button></div><input type="number" step="0.1" value={editEventModal.startTime} onChange={(e) => setEditEventModal({...editEventModal, startTime: parseFloat(e.target.value)})} className="w-full bg-[#111] border border-[#333] rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500" /></div>
                            <div className="space-y-1"><div className="flex justify-between"><label className="text-[10px] text-gray-400 uppercase font-semibold">End Time</label><button onClick={() => setEditEventModal(prev => prev ? {...prev, endTime: currentTime} : null)} className="text-[10px] text-blue-400 hover:text-blue-300">Set to Current</button></div><input type="number" step="0.1" value={editEventModal.endTime} onChange={(e) => setEditEventModal({...editEventModal, endTime: parseFloat(e.target.value)})} className="w-full bg-[#111] border border-[#333] rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500" /></div>
                            <div className="space-y-1"><label className="text-[10px] text-gray-400 uppercase font-semibold">Notes</label><textarea value={editEventModal.notes} onChange={(e) => setEditEventModal({...editEventModal, notes: e.target.value})} placeholder="Add tactical notes..." className="w-full bg-[#111] border border-[#333] rounded px-2 py-2 text-sm text-white focus:outline-none focus:border-blue-500 min-h-[60px]" /></div>
                        </div>
                        <div className="flex gap-2 pt-2 border-t border-[#333]"><button onClick={handleDeleteEventRequest} className="px-3 py-2 bg-red-900/20 text-red-400 hover:bg-red-900/40 rounded text-xs font-medium transition-colors">Delete</button><button onClick={saveEditedEvent} className="flex-1 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded text-xs font-medium transition-colors">Save Changes</button></div>
                    </motion.div>
                </div>
            )}
       </AnimatePresence>

       <AnimatePresence>
        {markerModal && (
            <div className="fixed inset-0 z-[60] pointer-events-none">
                 <div className="absolute inset-0 pointer-events-auto" onMouseDown={() => setMarkerModal(null)} />
                 <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} style={{ left: markerModal.x, top: markerModal.y }} className="absolute bg-[#1a1a1a] border border-[#333] p-4 rounded-xl w-64 shadow-2xl origin-bottom-left pointer-events-auto flex flex-col gap-3">
                    <div className="flex items-center justify-between pb-2 border-b border-[#333]"><h4 className="text-sm font-semibold text-white">{markerModal.mode === 'create' ? 'Add Marker' : 'Edit Marker'}</h4><button onClick={() => setMarkerModal(null)} className="text-gray-500 hover:text-white"><X className="w-4 h-4" /></button></div>
                    <div className="space-y-1"><label className="text-[10px] text-gray-400 uppercase font-semibold">Label</label><input type="text" autoFocus placeholder="Tactical Note..." value={markerModal.tempLabel} onChange={(e) => setMarkerModal({...markerModal, tempLabel: e.target.value})} onKeyDown={(e) => e.key === 'Enter' && saveMarker()} className="w-full bg-[#111] border border-[#333] rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500" /></div>
                    <div className="space-y-1"><label className="text-[10px] text-gray-400 uppercase font-semibold">Color</label><div className="flex gap-2">{['#ef4444', '#eab308', '#3b82f6', '#22c55e', '#a855f7', '#ffffff'].map(c => (<button key={c} onClick={() => setMarkerModal({...markerModal, tempColor: c})} className={`w-6 h-6 rounded-full border-2 transition-transform ${markerModal.tempColor === c ? 'border-white scale-110' : 'border-transparent ring-1 ring-white/10'}`} style={{ backgroundColor: c }} />))}</div></div>
                    <div className="flex gap-2 pt-2">{markerModal.mode === 'edit' && (<button onClick={deleteMarker} className="flex-1 py-1.5 bg-red-900/30 text-red-400 hover:bg-red-900/50 rounded text-xs font-medium transition-colors">Delete</button>)}<button onClick={saveMarker} className="flex-1 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded text-xs font-medium transition-colors">Save</button></div>
                 </motion.div>
            </div>
        )}
       </AnimatePresence>

       <AnimatePresence>
        {showCloseConfirm && (
          <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
             <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }} className="bg-[#1a1a1a] border border-[#333] p-6 rounded-xl w-80 shadow-2xl">
                <div className="flex items-center gap-3 text-amber-500 mb-4"><AlertTriangle className="w-6 h-6" /><h3 className="font-semibold text-white">End Session?</h3></div>
                <p className="text-gray-400 text-sm mb-6">Return to project selection? Unsaved changes are automatically saved to local session.</p>
                <div className="flex gap-3 justify-end"><button onClick={() => setShowCloseConfirm(false)} className="px-4 py-2 text-sm text-gray-300 hover:text-white hover:bg-[#222] rounded-lg">Cancel</button><button onClick={confirmClose} className="px-4 py-2 text-sm bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium">Exit Project</button></div>
             </motion.div>
          </div>
        )}
       </AnimatePresence>
    </div>
  );
};

const root = createRoot(document.getElementById('root')!);
root.render(<App />);