// Kitchen Studio — Interactive 2D Layout Engine
(() => {
  'use strict';

  const STORAGE_KEY = 'kitchen-studio-state-v1';
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const SNAP_MAGNET_THRESHOLD = 4.5; // inches

  // ---- Utilities ----
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const round2 = (v) => Math.round(v * 100) / 100;
  let idSeq = 1;
  const uid = (prefix = 'it') => `${prefix}-${Date.now().toString(36)}-${(idSeq++).toString(36)}`;

  function el(tag, attrs = {}, parent = null) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== undefined && v !== null) node.setAttribute(k, String(v));
    }
    if (parent) parent.appendChild(node);
    return node;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  // Format inches to selected unit
  function formatDim(inches, unit = state.unit) {
    if (!Number.isFinite(inches)) return '—';
    const v = Math.round(inches * 10) / 10;
    if (unit === 'in') return `${v % 1 === 0 ? v.toFixed(0) : v.toFixed(1)}"`;
    if (unit === 'cm') return `${Math.round(inches * 2.54)} cm`;
    if (unit === 'mm') return `${Math.round(inches * 25.4)} mm`;
    // ft-in
    const sign = inches < 0 ? '-' : '';
    const abs = Math.abs(inches);
    let ft = Math.floor(abs / 12);
    let rem = Math.round((abs - ft * 12) * 2) / 2;
    if (rem >= 12) { ft += 1; rem -= 12; }
    const remStr = rem % 1 === 0 ? rem.toFixed(0) : rem.toFixed(1);
    if (ft === 0) return `${sign}${remStr}"`;
    if (rem === 0) return `${sign}${ft}'`;
    return `${sign}${ft}' ${remStr}"`;
  }

  // Parse user dimension input: accepts `14' 6"`, `14'6`, `168"`, `168`, `420cm`, `4200mm`, `12.5ft`
  function parseDim(raw, fallback = 24) {
    const s = String(raw || '').trim().toLowerCase();
    if (!s) return fallback;
    const ftIn = s.match(/^(-?\d+(?:\.\d+)?)\s*(?:'|ft|feet)\s*(?:(\d+(?:\.\d+)?)\s*(?:"|in|inches)?)?$/);
    if (ftIn) {
      const f = parseFloat(ftIn[1]);
      const i = ftIn[2] ? parseFloat(ftIn[2]) : 0;
      return Math.max(1, f * 12 + i);
    }
    const mm = s.match(/^(-?\d+(?:\.\d+)?)\s*mm$/);
    if (mm) return Math.max(1, parseFloat(mm[1]) / 25.4);
    const cm = s.match(/^(-?\d+(?:\.\d+)?)\s*cm$/);
    if (cm) return Math.max(1, parseFloat(cm[1]) / 2.54);
    const m = s.match(/^(-?\d+(?:\.\d+)?)\s*m$/);
    if (m) return Math.max(1, parseFloat(m[1]) * 39.3701);
    const num = parseFloat(s.replace(/[^0-9.\-]/g, ''));
    if (!Number.isFinite(num) || num <= 0) return fallback;
    return state.unit === 'cm' ? num / 2.54 : state.unit === 'mm' ? num / 25.4 : num;
  }

  // Bounding box of an item in room coordinates
  function itemBox(item) {
    const swap = item.rot === 90 || item.rot === 270;
    const ew = swap ? item.d : item.w;
    const ed = swap ? item.w : item.d;
    const x = item.cx - ew / 2;
    const y = item.cy - ed / 2;
    return { x, y, w: ew, d: ed, x2: x + ew, y2: y + ed, cx: item.cx, cy: item.cy };
  }

  function makeItem(spec, left, top, rot = 0, overrides = {}) {
    const swap = rot === 90 || rot === 270;
    const w = overrides.w ?? spec.w;
    const d = overrides.d ?? spec.d;
    const ew = swap ? d : w;
    const ed = swap ? w : d;
    return {
      id: overrides.id || uid('it'),
      type: spec.type,
      name: overrides.name || spec.name,
      short: spec.short,
      layer: spec.layer,
      cx: left + ew / 2,
      cy: top + ed / 2,
      w,
      d,
      rot,
      fill: overrides.fill || spec.fill || '#eadbc8',
      clearance: overrides.clearance ?? spec.clearance ?? 0,
      resizable: spec.resizable !== false,
      hasFinish: !!spec.hasFinish,
      role: spec.role || null,
      stools: overrides.stools ?? spec.stools ?? 0,
      overhang: overrides.overhang ?? spec.overhang ?? 0,
      sideChairs: overrides.sideChairs ?? spec.sideChairs ?? 0,
      endChairs: overrides.endChairs ?? spec.endChairs ?? 0,
    };
  }

  // Standard ergonomic dining chair rules: 24" per side chair, 30"+ depth for end chairs
  function diningChairLimits(w, d) {
    const maxPerSide = Math.max(0, Math.floor(w / 24));
    const maxEnds = d >= 30 ? 2 : 0;
    return { maxPerSide, maxEnds, maxTotal: maxPerSide * 2 + maxEnds };
  }

  function clampDiningChairs(item) {
    if (item.type !== 'dining-table') return;
    const { maxPerSide, maxEnds } = diningChairLimits(item.w, item.d);
    item.sideChairs = clamp(parseInt(item.sideChairs ?? 0, 10) || 0, 0, maxPerSide);
    item.endChairs = clamp(parseInt(item.endChairs ?? 0, 10) || 0, 0, maxEnds);
  }

  function getCatalogForType(roomType = state.roomType) {
    return roomType === 'bathroom' ? (window.BATHROOM_CATALOG || window.KITCHEN_CATALOG) : window.KITCHEN_CATALOG;
  }

  function getCategoriesForType(roomType = state.roomType) {
    return roomType === 'bathroom' ? (window.BATHROOM_CATEGORIES || window.KITCHEN_CATEGORIES) : window.KITCHEN_CATEGORIES;
  }

  function getPresetsForType(roomType = state.roomType) {
    return roomType === 'bathroom' ? (window.BATHROOM_PRESETS || window.KITCHEN_PRESETS) : window.KITCHEN_PRESETS;
  }

  function defaultThemeForType(roomType) {
    if (!window.Kitchen3D) return {};
    const list = window.Kitchen3D.getThemePresetsForType
      ? window.Kitchen3D.getThemePresetsForType(roomType)
      : window.Kitchen3D.THEME_PRESETS;
    return { ...list[0] };
  }

  function defaultHeightsForType(roomType) {
    if (!window.Kitchen3D) {
      return roomType === 'bathroom'
        ? { ceiling: 96, baseCab: 33, counterThick: 1.5, upperBottom: 42, upperHeight: 34, tallHeight: 84 }
        : { ceiling: 96, baseCab: 34.5, counterThick: 1.5, upperBottom: 54, upperHeight: 36, tallHeight: 90 };
    }
    return roomType === 'bathroom' && window.Kitchen3D.DEFAULT_BATH_HEIGHTS
      ? { ...window.Kitchen3D.DEFAULT_BATH_HEIGHTS }
      : { ...window.Kitchen3D.DEFAULT_HEIGHTS };
  }

  function findSpec(type, roomType = state.roomType) {
    const primary = getCatalogForType(roomType);
    const other = roomType === 'bathroom' ? window.KITCHEN_CATALOG : (window.BATHROOM_CATALOG || []);
    return primary.find((c) => c.type === type) || other.find((c) => c.type === type) || primary[0];
  }

  function makePresetLayout(presetId, roomType = 'kitchen') {
    const pool = [...window.KITCHEN_PRESETS, ...(window.BATHROOM_PRESETS || [])];
    const preset = pool.find((p) => p.id === presetId) || getPresetsForType(roomType)[0];
    const resolvedType = (window.BATHROOM_PRESETS || []).some((p) => p.id === preset.id) ? 'bathroom' : 'kitchen';
    const room = JSON.parse(JSON.stringify(preset.room));
    const openings = JSON.parse(JSON.stringify(preset.openings || []));
    const items = [];
    const byType = (t) => findSpec(t, resolvedType);

    if (presetId === 'l-island') {
      // North wall run (rot 0, back at y=0, front faces south)
      items.push(makeItem(byType('fridge'), 10, 0, 0, { name: 'Fridge 36" French', w: 36, d: 30 }));
      items.push(makeItem(byType('base-cabinet'), 48, 0, 0, { name: 'Base Cabinet 24"', w: 24, d: 24 }));
      items.push(makeItem(byType('sink-base'), 72, 0, 0, { name: 'Sink Base 36"', w: 36, d: 24 }));
      items.push(makeItem(byType('dishwasher'), 108, 0, 0, { name: 'Dishwasher 24"', w: 24, d: 24 }));
      items.push(makeItem(byType('corner-base'), 132, 0, 0, { name: 'Corner Lazy Susan', w: 36, d: 36 }));

      // East wall run (rot 90, front faces west)
      items.push(makeItem(byType('base-cabinet'), 144, 36, 90, { name: 'Base Cabinet 24"', w: 24, d: 24 }));
      items.push(makeItem(byType('range'), 142, 60, 90, { name: 'Range 30"', w: 30, d: 26 }));
      items.push(makeItem(byType('drawer-base'), 144, 90, 90, { name: 'Drawer Bank 30"', w: 30, d: 24 }));
      items.push(makeItem(byType('base-cabinet'), 144, 120, 90, { name: 'Base Cabinet 24"', w: 24, d: 24 }));

      // Upper cabinets along east wall
      items.push(makeItem(byType('wall-cabinet'), 156, 36, 90, { name: 'Upper Cabinet 24"', w: 24, d: 12 }));
      items.push(makeItem(byType('range-hood'), 148, 60, 90, { name: 'Range Hood 30"', w: 30, d: 20 }));
      items.push(makeItem(byType('wall-cabinet'), 156, 90, 90, { name: 'Upper Cabinet 30"', w: 30, d: 12 }));
      items.push(makeItem(byType('wall-cabinet'), 156, 120, 90, { name: 'Upper Cabinet 24"', w: 24, d: 12 }));

      // Island centered with 36" side walkways & 42" main sink aisle (clear of west door swing)
      items.push(makeItem(byType('island'), 36, 66, 0, { name: 'Kitchen Island', w: 72, d: 39, stools: 3, overhang: 12 }));
    } else if (presetId === 'u-shape') {
      // North wall (36 + 12 + 36 + 24 + 36 = 144" flush)
      items.push(makeItem(byType('corner-base'), 0, 0, 0, { w: 36, d: 36 }));
      items.push(makeItem(byType('base-cabinet'), 36, 0, 0, { w: 12, d: 24, name: 'Base 12"' }));
      items.push(makeItem(byType('sink-base'), 48, 0, 0, { w: 36, d: 24 }));
      items.push(makeItem(byType('dishwasher'), 84, 0, 0, { w: 24, d: 24 }));
      items.push(makeItem(byType('corner-base'), 108, 0, 0, { w: 36, d: 36 }));
      // West wall (rot 270, front faces east)
      items.push(makeItem(byType('drawer-base'), 0, 36, 270, { w: 30, d: 24 }));
      items.push(makeItem(byType('fridge'), 0, 66, 270, { w: 36, d: 30 }));
      items.push(makeItem(byType('tall-pantry'), 0, 102, 270, { w: 24, d: 24 }));
      // East wall (rot 90, front faces west)
      items.push(makeItem(byType('base-cabinet'), 120, 36, 90, { w: 24, d: 24, name: 'Base 24"' }));
      items.push(makeItem(byType('range'), 118, 60, 90, { w: 30, d: 26 }));
      items.push(makeItem(byType('base-cabinet'), 120, 90, 90, { w: 30, d: 24, name: 'Base 30"' }));
      items.push(makeItem(byType('range-hood'), 124, 60, 90, { w: 30, d: 20 }));
      items.push(makeItem(byType('wall-cabinet'), 132, 90, 90, { w: 30, d: 12 }));
    } else if (presetId === 'galley') {
      // North wall (rot 0)
      items.push(makeItem(byType('fridge'), 6, 0, 0, { w: 36, d: 30 }));
      items.push(makeItem(byType('base-cabinet'), 42, 0, 0, { w: 24, d: 24, name: 'Base 24"' }));
      items.push(makeItem(byType('sink-base'), 66, 0, 0, { w: 36, d: 24 }));
      items.push(makeItem(byType('dishwasher'), 102, 0, 0, { w: 24, d: 24 }));
      items.push(makeItem(byType('base-cabinet'), 126, 0, 0, { w: 24, d: 24, name: 'Base 24"' }));
      // South wall (rot 180, front faces north)
      items.push(makeItem(byType('drawer-base'), 6, 84, 180, { w: 30, d: 24 }));
      items.push(makeItem(byType('base-cabinet'), 36, 84, 180, { w: 24, d: 24, name: 'Base 24"' }));
      items.push(makeItem(byType('range'), 60, 82, 180, { w: 30, d: 26 }));
      items.push(makeItem(byType('drawer-base'), 90, 84, 180, { w: 30, d: 24 }));
      items.push(makeItem(byType('tall-pantry'), 120, 84, 180, { w: 30, d: 24 }));
      items.push(makeItem(byType('range-hood'), 60, 88, 180, { w: 30, d: 20 }));
      items.push(makeItem(byType('wall-cabinet'), 6, 96, 180, { w: 30, d: 12 }));
      items.push(makeItem(byType('wall-cabinet'), 90, 96, 180, { w: 30, d: 12 }));
    } else if (presetId === 'primary-bath') {
      // 10' x 8' Primary Bath (120 x 96) — zero overlaps, code-compliant clearances
      items.push(makeItem(byType('shower-walkin'), 0, 0, 0, { name: 'Walk-in Shower 48"×36"', w: 48, d: 36 }));
      items.push(makeItem(byType('tub-freestanding'), 56, 2, 0, { name: 'Soaking Tub 60"×32"', w: 60, d: 32 }));
      items.push(makeItem(byType('vanity-double'), 0, 36, 270, { name: 'Double Vanity 60"', w: 60, d: 21 }));
      items.push(makeItem(byType('mirror'), 0, 42, 270, { name: 'Framed Mirror 48"', w: 48, d: 3 }));
      items.push(makeItem(byType('toilet'), 42, 68, 180, { name: 'Standard Toilet', w: 18, d: 28 }));
      items.push(makeItem(byType('towel-bar'), 117, 68, 90, { name: 'Heated Towel Bar 24"', w: 24, d: 3 }));
    } else if (presetId === 'guest-bath') {
      // 8' x 5' Full Guest Bath (96 x 60) — 15"+ toilet centerlines
      items.push(makeItem(byType('tub-alcove'), 66, 0, 90, { name: 'Alcove Tub 60"×30"', w: 60, d: 30 }));
      items.push(makeItem(byType('toilet'), 42, 0, 0, { name: 'Standard Toilet', w: 18, d: 28 }));
      items.push(makeItem(byType('vanity-single'), 3, 0, 0, { name: 'Single Vanity 30"', w: 30, d: 21 }));
      items.push(makeItem(byType('mirror'), 3, 0, 0, { name: 'Framed Mirror 30"', w: 30, d: 3 }));
    } else if (presetId === 'powder-room') {
      // 5' x 4'6" Powder Room (60 x 54) — 26" toilet front clearance
      items.push(makeItem(byType('vanity-single'), 4, 0, 0, { name: 'Single Vanity 24"', w: 24, d: 21 }));
      items.push(makeItem(byType('mirror'), 4, 0, 0, { name: 'Framed Mirror 24"', w: 24, d: 3 }));
      items.push(makeItem(byType('toilet'), 36, 0, 0, { name: 'Standard Toilet', w: 18, d: 28 }));
    }

    return { room, openings, items, roomType: resolvedType };
  }

  function createRoomRecord({ name, roomType = 'kitchen', presetId = null, room, openings, items, theme, heights }) {
    const layout = (room && items)
      ? { room, openings: openings || [], items }
      : makePresetLayout(presetId || (roomType === 'bathroom' ? 'primary-bath' : 'l-island'), roomType);
    return {
      id: uid('room'),
      name: name || (roomType === 'bathroom' ? 'Bathroom' : 'Kitchen'),
      roomType,
      room: layout.room,
      openings: layout.openings,
      items: layout.items,
      theme: theme ? { ...theme } : defaultThemeForType(roomType),
      heights: heights ? { ...heights } : defaultHeightsForType(roomType),
    };
  }

  // ---- Application State ----
  let state = {
    projectName: 'Home Studio',
    rooms: [],
    activeRoomId: null,
    roomType: 'kitchen',
    room: null,
    openings: [],
    items: [],
    unit: 'ft-in',
    snap: 3,
    overlays: {
      dims: true,
      clearance: true,
      triangle: true,
      wallCabs: true,
    },
    selectedId: null,
    selectedKind: null, // 'item' | 'opening' | 'multi'
    selectedIds: [],    // item IDs when multi-selecting
    activeCategory: 'all',
    searchQuery: '',
    mode: '2d', // '2d' | '3d'
    theme: defaultThemeForType('kitchen'),
    heights: defaultHeightsForType('kitchen'),
    view: { x: -40, y: -34, scale: 3.4 }, // SVG px per inch
  };
  let kitchen3d = null;
  let welcomeRoomType = 'kitchen';
  let addRoomType = 'kitchen';
  const historyByRoom = new Map(); // roomId -> { stack: [], index: -1 }

  let history = [];
  let historyIndex = -1;
  let activeGuides = [];
  let spaceHeld = false;
  let dragState = null;

  // ---- DOM References ----
  const svg = document.getElementById('kitchen-svg');
  const viewportG = document.getElementById('viewport');
  const layerRoom = document.getElementById('layer-room');
  const layerClearance = document.getElementById('layer-clearance');
  const layerBase = document.getElementById('layer-base');
  const layerCounter = document.getElementById('layer-counter');
  const layerFixtures = document.getElementById('layer-fixtures');
  const layerWallCabs = document.getElementById('layer-wall-cabs');
  const layerOpenings = document.getElementById('layer-openings');
  const layerTriangle = document.getElementById('layer-triangle');
  const layerGuides = document.getElementById('layer-guides');
  const layerDims = document.getElementById('layer-dims');
  const layerSelection = document.getElementById('layer-selection');
  const layerRuler = document.getElementById('layer-ruler');
  const btnToolRuler = document.getElementById('btn-tool-ruler');
  const btnToolSelect = document.getElementById('btn-tool-select');

  // Multi-select tool state (ephemeral)
  const selector = {
    active: false,
    marquee: null, // { x1, y1, x2, y2 }
  };

  // Ruler measurement tool state (ephemeral, never persisted)
  const ruler = {
    active: false,
    a: null,        // { x, y, snapped }
    b: null,        // { x, y, snapped }
    pinned: false,  // true once second endpoint placed
    dragging: null, // 'new' | 'a' | 'b' | null
    downPos: null,  // screen { x, y } to distinguish tap vs drag
  };

  const roomSummaryPill = document.getElementById('room-summary-pill');
  const projectTitleEl = document.getElementById('project-title');
  const roomTabsList = document.getElementById('room-tabs-list');
  const btnCamSink = document.getElementById('btn-cam-sink');
  const btnCamFocal = document.getElementById('btn-cam-focal');
  const btnToggleWallCabs = document.getElementById('btn-toggle-wall-cabs');

  function getActiveRoomRecord() {
    return state.rooms.find((r) => r.id === state.activeRoomId) || state.rooms[0] || null;
  }

  function syncActiveRoomToArray() {
    const rec = getActiveRoomRecord();
    if (!rec) return;
    rec.roomType = state.roomType;
    rec.room = state.room;
    rec.openings = state.openings;
    rec.items = state.items;
    rec.theme = state.theme;
    rec.heights = state.heights;
  }

  function loadActiveRoomFromRecord(rec) {
    if (!rec) return;
    state.activeRoomId = rec.id;
    state.roomType = rec.roomType === 'bathroom' ? 'bathroom' : 'kitchen';
    state.room = rec.room;
    state.openings = rec.openings || [];
    state.items = rec.items || [];
    state.theme = rec.theme ? { ...rec.theme } : defaultThemeForType(state.roomType);
    state.heights = rec.heights ? { ...rec.heights } : defaultHeightsForType(state.roomType);
    if (!historyByRoom.has(rec.id)) {
      historyByRoom.set(rec.id, { stack: [], index: -1 });
    }
    const h = historyByRoom.get(rec.id);
    history = h.stack;
    historyIndex = h.index;
  }

  function getProjectSlug() {
    const clean = String(state.projectName || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return clean && clean !== 'home-studio' && clean !== 'kitchen-studio' ? clean : 'home';
  }

  function getRoomSlug() {
    const rec = getActiveRoomRecord();
    const rSlug = String(rec ? rec.name : state.roomType).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || state.roomType;
    return state.rooms.length > 1 ? `${getProjectSlug()}-${rSlug}` : getProjectSlug();
  }

  function syncProjectTitle() {
    const name = String(state.projectName || '').trim() || 'Home Studio';
    if (projectTitleEl) projectTitleEl.textContent = name;
    document.title = name === 'Home Studio' ? 'Home Studio — Layout Planner' : `${name} — Home Studio`;
  }

  function syncRoomTypeUi() {
    const isBath = state.roomType === 'bathroom';
    if (appShell) appShell.dataset.roomType = state.roomType;
    if (btnToggleWallCabs) {
      btnToggleWallCabs.textContent = isBath ? 'Mirrors' : 'Uppers';
      btnToggleWallCabs.title = isBath ? 'Show or hide mirrors, medicine cabinets & wall shelves' : 'Show or hide upper/wall cabinets';
    }
    if (btnCamSink) btnCamSink.textContent = isBath ? 'Vanity View' : 'Sink View';
    if (btnCamFocal) btnCamFocal.textContent = isBath ? 'Shower / Tub' : 'Island View';
    if (workTriangleBadge) workTriangleBadge.hidden = isBath;
  }

  function renderRoomTabs() {
    if (!roomTabsList) return;
    roomTabsList.innerHTML = '';
    const canDelete = state.rooms.length > 1;
    for (const rec of state.rooms) {
      const wrap = document.createElement('div');
      const active = rec.id === state.activeRoomId;
      wrap.className = `room-tab${active ? ' is-active' : ''}${rec.roomType === 'bathroom' ? ' is-bath' : ''}`;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.role = 'tab';
      btn.className = 'room-tab-main';
      btn.setAttribute('aria-selected', String(active));
      const badge = document.createElement('span');
      badge.className = 'room-tab-kind';
      badge.textContent = rec.roomType === 'bathroom' ? 'Bath' : 'Kit';
      const label = document.createElement('span');
      label.textContent = rec.name;
      btn.append(badge, label);
      btn.addEventListener('click', () => switchRoom(rec.id));
      wrap.appendChild(btn);

      if (canDelete) {
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'room-tab-del';
        del.textContent = '×';
        del.title = `Delete ${rec.name}`;
        del.setAttribute('aria-label', `Delete ${rec.name}`);
        del.addEventListener('click', (e) => {
          e.stopPropagation();
          deleteRoom(rec.id);
        });
        wrap.appendChild(del);
      }

      roomTabsList.appendChild(wrap);
    }
  }

  // ---- In-App Confirmation / Notice Modal (no native alert/confirm) ----
  const dialogConfirm = document.getElementById('dialog-confirm');
  const confirmTitleEl = document.getElementById('dialog-confirm-title');
  const confirmMsgEl = document.getElementById('dialog-confirm-message');
  const confirmCancelBtn = document.getElementById('btn-confirm-cancel');
  const confirmOkBtn = document.getElementById('btn-confirm-ok');

  function showConfirm({ title = 'Confirm Action', message = '', confirmLabel = 'Continue', cancelLabel = 'Cancel', danger = false } = {}) {
    return new Promise((resolve) => {
      if (!dialogConfirm || typeof dialogConfirm.showModal !== 'function') {
        resolve(true);
        return;
      }
      confirmTitleEl.textContent = title;
      confirmMsgEl.textContent = message;
      confirmCancelBtn.hidden = false;
      confirmCancelBtn.textContent = cancelLabel;
      confirmOkBtn.textContent = confirmLabel;
      confirmOkBtn.classList.toggle('btn-danger-solid', !!danger);
      confirmOkBtn.classList.toggle('btn-primary', !danger);
      dialogConfirm.returnValue = 'cancel';
      const onClose = () => {
        dialogConfirm.removeEventListener('close', onClose);
        resolve(dialogConfirm.returnValue === 'ok');
      };
      dialogConfirm.addEventListener('close', onClose);
      dialogConfirm.showModal();
    });
  }

  function showNotice({ title = 'Notice', message = '', okLabel = 'OK' } = {}) {
    return new Promise((resolve) => {
      if (!dialogConfirm || typeof dialogConfirm.showModal !== 'function') {
        resolve();
        return;
      }
      confirmTitleEl.textContent = title;
      confirmMsgEl.textContent = message;
      confirmCancelBtn.hidden = true;
      confirmOkBtn.textContent = okLabel;
      confirmOkBtn.classList.remove('btn-danger-solid');
      confirmOkBtn.classList.add('btn-primary');
      dialogConfirm.returnValue = 'ok';
      const onClose = () => {
        dialogConfirm.removeEventListener('close', onClose);
        resolve();
      };
      dialogConfirm.addEventListener('close', onClose);
      dialogConfirm.showModal();
    });
  }

  async function deleteRoom(roomId) {
    if (state.rooms.length <= 1) return false;
    const target = state.rooms.find((r) => r.id === roomId);
    if (!target) return false;
    const ok = await showConfirm({
      title: `Delete "${target.name}"?`,
      message: `All items and openings in "${target.name}" will be permanently removed from this project.`,
      confirmLabel: 'Delete Room',
      cancelLabel: 'Keep Room',
      danger: true,
    });
    if (!ok) return false;
    const wasActive = roomId === state.activeRoomId;
    state.rooms = state.rooms.filter((r) => r.id !== roomId);
    historyByRoom.delete(roomId);
    if (wasActive) {
      loadActiveRoomFromRecord(state.rooms[0]);
      if (history.length === 0) pushHistory();
      syncRoomTypeUi();
      renderCategoryTabs();
      renderCatalog();
      buildPresetsUi();
      updateHistoryButtons();
      zoomFit();
      renderAll();
    }
    renderRoomTabs();
    persist();
    return true;
  }

  function switchRoom(roomId) {
    if (!roomId || roomId === state.activeRoomId) return;
    syncActiveRoomToArray();
    const curHist = historyByRoom.get(state.activeRoomId);
    if (curHist) { curHist.stack = history; curHist.index = historyIndex; }

    const next = state.rooms.find((r) => r.id === roomId);
    if (!next) return;
    clearSelection();
    if (ruler.active) setRulerActive(false);
    if (selector.active) setSelectToolActive(false);
    state.activeCategory = 'all';
    loadActiveRoomFromRecord(next);
    if (history.length === 0) pushHistory();
    syncRoomTypeUi();
    renderRoomTabs();
    renderCategoryTabs();
    renderCatalog();
    buildPresetsUi();
    updateHistoryButtons();
    if (state.mode === '3d') {
      renderThemePanel();
      sync3D();
      if (kitchen3d) kitchen3d.setCameraPreset('corner-sw');
    }
    zoomFit();
    renderAll();
    persist();
  }
  const catalogList = document.getElementById('catalog-list');
  const categoryTabs = document.getElementById('category-tabs');
  const catalogSearch = document.getElementById('catalog-search');
  const inspectorContent = document.getElementById('inspector-content');
  const themeContent = document.getElementById('theme-content');
  const view3dStage = document.getElementById('view3d-stage');
  const hud2dBottom = document.getElementById('hud-2d-bottom');
  const btnMode2d = document.getElementById('btn-mode-2d');
  const btnMode3d = document.getElementById('btn-mode-3d');
  const appShell = document.querySelector('.app-shell');
  const mobileTabInspLabel = document.getElementById('mobile-tab-inspector-label');
  const isCoarsePointer = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const activePointers = new Map();
  let pinchState = null;

  function setMobilePanel(panel) {
    if (!appShell) return;
    appShell.dataset.mobilePanel = panel;
    document.querySelectorAll('.mobile-tab').forEach((btn) => {
      const active = btn.dataset.mobilePanel === panel;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    if (panel === 'canvas') {
      requestAnimationFrame(() => {
        if (state.mode === '3d') sync3D();
        else applyViewTransform();
      });
    }
  }
  const zoomReadout = document.getElementById('zoom-readout');
  const cursorCoords = document.getElementById('cursor-coords');
  const workTriangleBadge = document.getElementById('work-triangle-badge');
  const canvasAlerts = document.getElementById('canvas-alerts');
  const btnUndo = document.getElementById('btn-undo');
  const btnRedo = document.getElementById('btn-redo');

  // ---- Persistence & History ----
  function snapshot() {
    return JSON.stringify({
      room: state.room,
      openings: state.openings,
      items: state.items,
    });
  }

  function pushHistory() {
    syncActiveRoomToArray();
    const snap = snapshot();
    if (historyIndex >= 0 && history[historyIndex] === snap) return;
    history = history.slice(0, historyIndex + 1);
    history.push(snap);
    if (history.length > 60) history.shift();
    historyIndex = history.length - 1;
    const hRec = historyByRoom.get(state.activeRoomId);
    if (hRec) { hRec.stack = history; hRec.index = historyIndex; }
    updateHistoryButtons();
    persist();
  }

  function restoreSnapshot(snap) {
    const parsed = JSON.parse(snap);
    state.room = parsed.room;
    state.openings = parsed.openings || [];
    state.items = parsed.items || [];
    syncActiveRoomToArray();
    if (state.selectedId && !getSelected()) {
      clearSelection();
    }
    persist();
    renderAll();
  }

  function undo() {
    if (historyIndex <= 0) return;
    historyIndex -= 1;
    restoreSnapshot(history[historyIndex]);
    updateHistoryButtons();
  }

  function redo() {
    if (historyIndex >= history.length - 1) return;
    historyIndex += 1;
    restoreSnapshot(history[historyIndex]);
    updateHistoryButtons();
  }

  function updateHistoryButtons() {
    btnUndo.disabled = historyIndex <= 0;
    btnRedo.disabled = historyIndex >= history.length - 1;
  }

  function normalizeProjectData(saved) {
    if (!saved) return null;
    // v3 multi-room format
    if (Array.isArray(saved.rooms) && saved.rooms.length > 0) {
      const rooms = saved.rooms.filter((r) => r && r.room && r.room.w && r.room.d).map((r, i) => ({
        id: r.id || uid('room'),
        name: r.name || (r.roomType === 'bathroom' ? `Bathroom ${i + 1}` : `Kitchen ${i + 1}`),
        roomType: r.roomType === 'bathroom' ? 'bathroom' : 'kitchen',
        room: r.room,
        openings: r.openings || [],
        items: (r.items || []).map((it) => (it.type === 'countertop' ? { ...it, layer: 'counter' } : it)),
        theme: r.theme ? { ...r.theme } : defaultThemeForType(r.roomType === 'bathroom' ? 'bathroom' : 'kitchen'),
        heights: r.heights ? { ...r.heights } : defaultHeightsForType(r.roomType === 'bathroom' ? 'bathroom' : 'kitchen'),
      }));
      if (!rooms.length) return null;
      const activeId = rooms.some((r) => r.id === saved.activeRoomId) ? saved.activeRoomId : rooms[0].id;
      return {
        projectName: saved.projectName ? String(saved.projectName) : null,
        unit: saved.unit,
        snap: saved.snap,
        overlays: saved.overlays,
        activeRoomId: activeId,
        rooms,
      };
    }
    // Legacy v1 / v2 single-room format -> wrap seamlessly into 1-room v3 project
    if (saved.room && saved.room.w && saved.room.d) {
      const rec = createRoomRecord({
        name: 'Main Kitchen',
        roomType: 'kitchen',
        room: saved.room,
        openings: saved.openings || [],
        items: (saved.items || []).map((it) => (it.type === 'countertop' ? { ...it, layer: 'counter' } : it)),
        theme: saved.theme,
        heights: saved.heights,
      });
      return {
        projectName: saved.projectName ? String(saved.projectName) : null,
        unit: saved.unit,
        snap: saved.snap,
        overlays: saved.overlays,
        activeRoomId: rec.id,
        rooms: [rec],
      };
    }
    return null;
  }

  function persist() {
    syncActiveRoomToArray();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        version: 3,
        projectName: state.projectName,
        activeRoomId: state.activeRoomId,
        rooms: state.rooms,
        unit: state.unit,
        snap: state.snap,
        overlays: state.overlays,
      }));
    } catch (_) { /* ignore storage quota */ }
  }

  function loadInitialState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const norm = normalizeProjectData(JSON.parse(raw));
        if (norm) {
          state.rooms = norm.rooms;
          if (norm.projectName) state.projectName = norm.projectName;
          if (norm.unit) state.unit = norm.unit;
          if (norm.snap !== undefined) state.snap = norm.snap;
          if (norm.overlays) state.overlays = { ...state.overlays, ...norm.overlays };
          const active = state.rooms.find((r) => r.id === norm.activeRoomId) || state.rooms[0];
          loadActiveRoomFromRecord(active);
          return;
        }
      }
    } catch (_) { /* ignore corrupt save */ }
    const def = createRoomRecord({ name: 'Main Kitchen', roomType: 'kitchen', presetId: 'l-island' });
    state.rooms = [def];
    loadActiveRoomFromRecord(def);
  }

  function getSelected() {
    if (!state.selectedId) return null;
    if (state.selectedKind === 'opening') return state.openings.find((o) => o.id === state.selectedId) || null;
    return state.items.find((i) => i.id === state.selectedId) || null;
  }

  function getSelectedItems() {
    if (state.selectedKind === 'multi') {
      const idSet = new Set(state.selectedIds);
      return state.items.filter((i) => idSet.has(i.id));
    }
    if (state.selectedKind === 'item' && state.selectedId) {
      const it = state.items.find((i) => i.id === state.selectedId);
      return it ? [it] : [];
    }
    return [];
  }

  function isItemSelected(id) {
    if (state.selectedKind === 'multi') return state.selectedIds.includes(id);
    return state.selectedKind === 'item' && state.selectedId === id;
  }

  function clearSelection() {
    state.selectedId = null;
    state.selectedKind = null;
    state.selectedIds = [];
  }

  function setSingleSelection(kind, id) {
    state.selectedKind = kind;
    state.selectedId = id;
    state.selectedIds = kind === 'item' ? [id] : [];
  }

  function setMultiSelection(ids) {
    const unique = Array.from(new Set(ids)).filter((id) => state.items.some((i) => i.id === id));
    if (unique.length === 0) clearSelection();
    else if (unique.length === 1) setSingleSelection('item', unique[0]);
    else {
      state.selectedKind = 'multi';
      state.selectedId = null;
      state.selectedIds = unique;
    }
  }

  function getGroupBounds(items) {
    if (!items.length) return null;
    let x = Infinity;
    let y = Infinity;
    let x2 = -Infinity;
    let y2 = -Infinity;
    for (const it of items) {
      const b = itemBox(it);
      if (b.x < x) x = b.x;
      if (b.y < y) y = b.y;
      if (b.x2 > x2) x2 = b.x2;
      if (b.y2 > y2) y2 = b.y2;
    }
    return { x, y, x2, y2, w: x2 - x, d: y2 - y, cx: (x + x2) / 2, cy: (y + y2) / 2 };
  }

  function setSelectToolActive(on) {
    selector.active = !!on;
    if (selector.active && ruler.active) setRulerActive(false);
    if (btnToolSelect) {
      btnToolSelect.classList.toggle('is-active', selector.active);
      btnToolSelect.setAttribute('aria-pressed', String(selector.active));
    }
    svg.classList.toggle('is-selecting', selector.active);
    if (!selector.active) selector.marquee = null;
    renderAll();
  }

  // ---- Geometry & Collision Checks ----
  function getNotchRect(room) {
    if (!room.shape || room.shape === 'rect') return null;
    const nw = clamp(room.notchW || 36, 12, room.w - 24);
    const nd = clamp(room.notchD || 36, 12, room.d - 24);
    switch (room.shape) {
      case 'l-tr': return { x: room.w - nw, y: 0, w: nw, d: nd };
      case 'l-tl': return { x: 0, y: 0, w: nw, d: nd };
      case 'l-br': return { x: room.w - nw, y: room.d - nd, w: nw, d: nd };
      case 'l-bl': return { x: 0, y: room.d - nd, w: nw, d: nd };
      default: return null;
    }
  }

  function getRoomPolygonPoints(room) {
    const W = room.w;
    const D = room.d;
    const n = getNotchRect(room);
    if (!n) return [[0, 0], [W, 0], [W, D], [0, D]];
    switch (room.shape) {
      case 'l-tr': return [[0, 0], [n.x, 0], [n.x, n.d], [W, n.d], [W, D], [0, D]];
      case 'l-tl': return [[n.w, 0], [W, 0], [W, D], [0, D], [0, n.d], [n.w, n.d]];
      case 'l-br': return [[0, 0], [W, 0], [W, n.y], [n.x, n.y], [n.x, D], [0, D]];
      case 'l-bl': return [[0, 0], [W, 0], [W, D], [n.w, D], [n.w, n.y], [0, n.y]];
      default: return [[0, 0], [W, 0], [W, D], [0, D]];
    }
  }

  function rectsOverlap(a, b, eps = 0.25) {
    return a.x < b.x2 - eps && a.x2 > b.x + eps && a.y < b.y2 - eps && a.y2 > b.y + eps;
  }

  function isOutOfBounds(box, room) {
    const eps = 0.4;
    if (box.x < -eps || box.y < -eps || box.x2 > room.w + eps || box.y2 > room.d + eps) return true;
    const notch = getNotchRect(room);
    if (notch && rectsOverlap(box, { ...notch, x2: notch.x + notch.w, y2: notch.y + notch.d }, 0.4)) {
      return true;
    }
    return false;
  }

  function computeIssues() {
    const collidingIds = new Set();
    const outOfBoundsIds = new Set();
    const ruleWarnings = [];
    const baseItems = state.items.filter((i) => i.layer === 'base');
    const wallItems = state.items.filter((i) => i.layer === 'wall');
    const counterItems = state.items.filter((i) => i.layer === 'counter');

    for (const item of state.items) {
      if (isOutOfBounds(itemBox(item), state.room)) outOfBoundsIds.add(item.id);
    }

    const checkPairs = (arr) => {
      for (let i = 0; i < arr.length; i++) {
        const bi = itemBox(arr[i]);
        for (let j = i + 1; j < arr.length; j++) {
          const bj = itemBox(arr[j]);
          if (rectsOverlap(bi, bj)) {
            collidingIds.add(arr[i].id);
            collidingIds.add(arr[j].id);
          }
        }
      }
    };
    checkPairs(baseItems);
    checkPairs(counterItems);
    if (state.overlays.wallCabs) checkPairs(wallItems);

    // Real-world cross-layer checks:
    const isBath = state.roomType === 'bathroom';
    const tallNoUpperTypes = new Set(['tall-pantry', 'wall-oven', 'oven-mw-stack', 'linen-tower']);
    const noCounterTypes = new Set(['tall-pantry', 'wall-oven', 'oven-mw-stack', 'fridge', 'fridge-counter', 'range', 'dining-table', 'linen-tower']);
    for (const ctr of counterItems) {
      const bc = itemBox(ctr);
      for (const b of baseItems) {
        if (!noCounterTypes.has(b.type)) continue;
        if (rectsOverlap(bc, itemBox(b), 1)) {
          collidingIds.add(ctr.id);
          ruleWarnings.push(`Countertop crosses ${b.name}`);
        }
      }
    }
    if (state.overlays.wallCabs) {
      for (const up of wallItems) {
        const bu = itemBox(up);
        for (const b of baseItems) {
          if (!tallNoUpperTypes.has(b.type)) continue;
          // Allow Wall Microwave (Upper) stacked directly above Wall Oven 30"
          if (up.type === 'wall-microwave' && b.type === 'wall-oven') continue;
          if (rectsOverlap(bu, itemBox(b), 1)) {
            collidingIds.add(up.id);
            ruleWarnings.push(`${up.name} overlaps full-height ${b.name}`);
          }
        }
        // Check upper cabinets / mirrors crossing window openings
        for (const op of state.openings) {
          if (op.type !== 'opening-window') continue;
          const isH = op.wall === 'n' || op.wall === 's';
          const ob = isH
            ? { x: op.offset, y: op.wall === 'n' ? 0 : state.room.d - 6, x2: op.offset + op.w, y2: op.wall === 'n' ? 6 : state.room.d }
            : { x: op.wall === 'w' ? 0 : state.room.w - 6, y: op.offset, x2: op.wall === 'w' ? 6 : state.room.w, y2: op.offset + op.w };
          if (rectsOverlap(bu, ob, 1)) {
            ruleWarnings.push(`${up.name} crosses window opening`);
          }
        }
      }
    }

    // Bathroom plumbing / IRC code checks (toilet 15" centerline to side, 21" front clearance)
    if (isBath) {
      const toilets = baseItems.filter((i) => i.role === 'toilet');
      for (const wc of toilets) {
        const bw = itemBox(wc);
        const horizFace = wc.rot === 0 || wc.rot === 180;
        const sideLeft = horizFace ? bw.cx : bw.cy;
        const sideRight = horizFace ? (state.room.w - bw.cx) : (state.room.d - bw.cy);
        if (sideLeft < 14.5 || sideRight < 14.5) {
          ruleWarnings.push(`${wc.name} needs 15" min centerline to side wall`);
        }
        // Check adjacent fixtures squeezing centerline
        for (const other of baseItems) {
          if (other.id === wc.id) continue;
          const bo = itemBox(other);
          if (horizFace) {
            if (bw.y < bo.y2 - 2 && bw.y2 > bo.y + 2) {
              if (bo.x >= bw.x2 - 1 && (bo.x - bw.cx) < 14.5) ruleWarnings.push(`Toilet tight next to ${other.name} (<15" centerline)`);
              if (bo.x2 <= bw.x + 1 && (bw.cx - bo.x2) < 14.5) ruleWarnings.push(`Toilet tight next to ${other.name} (<15" centerline)`);
            }
          } else {
            if (bw.x < bo.x2 - 2 && bw.x2 > bo.x + 2) {
              if (bo.y >= bw.y2 - 1 && (bo.y - bw.cy) < 14.5) ruleWarnings.push(`Toilet tight next to ${other.name} (<15" centerline)`);
              if (bo.y2 <= bw.y + 1 && (bw.cy - bo.y2) < 14.5) ruleWarnings.push(`Toilet tight next to ${other.name} (<15" centerline)`);
            }
          }
        }
        // Front clearance check (21" minimum)
        let frontClear = Infinity;
        if (wc.rot === 0) frontClear = state.room.d - bw.y2;
        if (wc.rot === 180) frontClear = bw.y;
        if (wc.rot === 270) frontClear = state.room.w - bw.x2;
        if (wc.rot === 90) frontClear = bw.x;
        for (const other of baseItems) {
          if (other.id === wc.id) continue;
          const bo = itemBox(other);
          if (wc.rot === 0 && bw.x < bo.x2 - 2 && bw.x2 > bo.x + 2 && bo.y >= bw.y2 - 1) frontClear = Math.min(frontClear, bo.y - bw.y2);
          if (wc.rot === 180 && bw.x < bo.x2 - 2 && bw.x2 > bo.x + 2 && bo.y2 <= bw.y + 1) frontClear = Math.min(frontClear, bw.y - bo.y2);
          if (wc.rot === 270 && bw.y < bo.y2 - 2 && bw.y2 > bo.y + 2 && bo.x >= bw.x2 - 1) frontClear = Math.min(frontClear, bo.x - bw.x2);
          if (wc.rot === 90 && bw.y < bo.y2 - 2 && bw.y2 > bo.y + 2 && bo.x2 <= bw.x + 1) frontClear = Math.min(frontClear, bw.x - bo.x2);
        }
        if (frontClear < 20.5) {
          ruleWarnings.push(`Toilet front clearance is ${formatDim(Math.max(0, frontClear))} (21" min)`);
        }
      }
    }

    // Check tight walkway clearances around islands / dining tables
    const tightAisles = [];
    const islands = baseItems.filter((i) => i.type === 'island' || i.type === 'dining-table');
    for (const isl of islands) {
      const bi = itemBox(isl);
      for (const other of baseItems) {
        if (other.id === isl.id) continue;
        const bo = itemBox(other);
        // horizontal gap when vertically overlapping
        if (bi.y < bo.y2 - 2 && bi.y2 > bo.y + 2) {
          const gapR = bo.x - bi.x2;
          const gapL = bi.x - bo.x2;
          if (gapR > 0 && gapR < 36) tightAisles.push({ gap: gapR, a: isl.name, b: other.name });
          if (gapL > 0 && gapL < 36) tightAisles.push({ gap: gapL, a: isl.name, b: other.name });
        }
        // vertical gap when horizontally overlapping
        if (bi.x < bo.x2 - 2 && bi.x2 > bo.x + 2) {
          const gapB = bo.y - bi.y2;
          const gapT = bi.y - bo.y2;
          if (gapB > 0 && gapB < 36) tightAisles.push({ gap: gapB, a: isl.name, b: other.name });
          if (gapT > 0 && gapT < 36) tightAisles.push({ gap: gapT, a: isl.name, b: other.name });
        }
      }
    }

    // Min aisle gap across islands
    let minIslandGap = null;
    for (const isl of islands) {
      const bi = itemBox(isl);
      for (const other of baseItems) {
        if (other.id === isl.id) continue;
        const bo = itemBox(other);
        if (bi.y < bo.y2 - 2 && bi.y2 > bo.y + 2) {
          const g = Math.max(bo.x - bi.x2, bi.x - bo.x2);
          if (g > 0 && (minIslandGap === null || g < minIslandGap)) minIslandGap = g;
        }
        if (bi.x < bo.x2 - 2 && bi.x2 > bo.x + 2) {
          const g = Math.max(bo.y - bi.y2, bi.y - bo.y2);
          if (g > 0 && (minIslandGap === null || g < minIslandGap)) minIslandGap = g;
        }
      }
    }

    return { collidingIds, outOfBoundsIds, tightAisles, minIslandGap, ruleWarnings };
  }

  function computeWorkTriangle() {
    const sink = state.items.find((i) => i.role === 'sink');
    const range = state.items.find((i) => i.role === 'range');
    const fridge = state.items.find((i) => i.role === 'fridge');
    if (!sink || !range || !fridge) return null;
    const dist = (a, b) => Math.hypot(a.cx - b.cx, a.cy - b.cy);
    const sr = dist(sink, range);
    const sf = dist(sink, fridge);
    const rf = dist(range, fridge);
    const total = sr + sf + rf;
    const legsOk = [sr, sf, rf].every((l) => l >= 48 && l <= 108);
    const totalOk = total >= 144 && total <= 312;
    return { sink, range, fridge, sr, sf, rf, total, ok: legsOk && totalOk, legsOk, totalOk };
  }

  // ---- Coordinate Mapping & Zoom/Pan ----
  function applyViewTransform() {
    const { x, y, scale } = state.view;
    viewportG.setAttribute('transform', `translate(${x}, ${y}) scale(${scale})`);
    zoomReadout.textContent = `${Math.round((scale / 3.4) * 100)}%`;
  }

  function screenToRoom(clientX, clientY) {
    const rect = svg.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: (sx - state.view.x) / state.view.scale,
      y: (sy - state.view.y) / state.view.scale,
    };
  }

  function zoomFit() {
    const rect = svg.getBoundingClientRect();
    const pad = 56;
    const rw = state.room.w + state.room.wallT * 2 + 28;
    const rd = state.room.d + state.room.wallT * 2 + 28;
    const scale = Math.min((rect.width - pad * 2) / rw, (rect.height - pad * 2) / rd);
    const clamped = clamp(scale, 0.8, 12);
    state.view.scale = clamped;
    state.view.x = (rect.width - state.room.w * clamped) / 2;
    state.view.y = (rect.height - state.room.d * clamped) / 2;
    applyViewTransform();
  }

  function zoomAt(factor, clientX, clientY) {
    const rect = svg.getBoundingClientRect();
    const px = clientX !== undefined ? clientX - rect.left : rect.width / 2;
    const py = clientY !== undefined ? clientY - rect.top : rect.height / 2;
    const rx = (px - state.view.x) / state.view.scale;
    const ry = (py - state.view.y) / state.view.scale;
    const next = clamp(state.view.scale * factor, 0.6, 16);
    state.view.scale = next;
    state.view.x = px - rx * next;
    state.view.y = py - ry * next;
    applyViewTransform();
  }

  // ---- Snapping Engine ----
  function snapValue(v) {
    const s = state.snap;
    if (!s || s <= 0) return v;
    return Math.round(v / s) * s;
  }

  function computeSnappedCenter(item, desiredCx, desiredCy) {
    const swap = item.rot === 90 || item.rot === 270;
    const ew = swap ? item.d : item.w;
    const ed = swap ? item.w : item.d;
    const hw = ew / 2;
    const hd = ed / 2;

    let left = snapValue(desiredCx - hw);
    let top = snapValue(desiredCy - hd);

    const guides = [];
    const targetsX = [0, state.room.w];
    const targetsY = [0, state.room.d];
    const notch = getNotchRect(state.room);
    if (notch) {
      targetsX.push(notch.x, notch.x + notch.w);
      targetsY.push(notch.y, notch.y + notch.d);
    }

    // Add edges of other items on same layer (or base items for fixtures)
    for (const other of state.items) {
      if (other.id === item.id) continue;
      if (item.layer === 'wall' && other.layer !== 'wall' && other.layer !== 'base') continue;
      const b = itemBox(other);
      targetsX.push(b.x, b.x2);
      targetsY.push(b.y, b.y2);
    }

    // Snap left or right edge magnetically
    let bestDx = SNAP_MAGNET_THRESHOLD;
    let snapLineX = null;
    for (const tx of targetsX) {
      const dLeft = Math.abs(left - tx);
      if (dLeft < bestDx) { bestDx = dLeft; left = tx; snapLineX = tx; }
      const dRight = Math.abs(left + ew - tx);
      if (dRight < bestDx) { bestDx = dRight; left = tx - ew; snapLineX = tx; }
    }
    if (snapLineX !== null) guides.push({ axis: 'x', pos: snapLineX });

    // Snap top or bottom edge magnetically
    let bestDy = SNAP_MAGNET_THRESHOLD;
    let snapLineY = null;
    for (const ty of targetsY) {
      const dTop = Math.abs(top - ty);
      if (dTop < bestDy) { bestDy = dTop; top = ty; snapLineY = ty; }
      const dBottom = Math.abs(top + ed - ty);
      if (dBottom < bestDy) { bestDy = dBottom; top = ty - ed; snapLineY = ty; }
    }
    if (snapLineY !== null) guides.push({ axis: 'y', pos: snapLineY });

    // Soft-clamp within outer room + small margin so items can't vanish offscreen
    left = clamp(left, -12, state.room.w - ew + 12);
    top = clamp(top, -12, state.room.d - ed + 12);

    return { cx: left + hw, cy: top + hd, guides };
  }

  // ---- Architectural SVG Symbol Rendering ----
  function renderItemGraphic(g, item, flags) {
    const { w, d, type, fill } = item;
    const x = -w / 2;
    const y = -d / 2;
    const stroke = flags.colliding ? '#dc2626' : flags.outOfBounds ? '#c2410c' : flags.selected ? '#b45309' : '#334155';
    const strokeW = flags.selected || flags.colliding ? 0.9 : 0.55;

    if (type === 'wall-cabinet' || type === 'floating-shelf' || type === 'wall-microwave') {
      el('rect', {
        x, y, width: w, height: d,
        fill: type === 'floating-shelf' ? 'rgba(254, 243, 199, 0.7)' : 'url(#hatch-wall-cab)',
        stroke: flags.selected ? '#b45309' : '#2563eb',
        'stroke-width': flags.selected ? 0.85 : 0.55,
        'stroke-dasharray': '2.4 1.5',
      }, g);
      el('rect', {
        x, y, width: w, height: d,
        fill: type === 'floating-shelf' ? 'rgba(254, 243, 199, 0.32)' : 'rgba(147, 197, 253, 0.24)',
        stroke: 'none',
      }, g);
      el('line', { x1: x, y1: y + d - 1, x2: x + w, y2: y + d - 1, stroke: '#2563eb', 'stroke-width': 0.35, 'stroke-dasharray': '1.5 1.2' }, g);
      if (type === 'wall-microwave') {
        el('rect', { x: x + 3, y: y + d - 2.6, width: w - 6, height: 1.5, fill: '#1d4ed8', rx: 0.3, opacity: 0.7 }, g);
      }
    } else if (type === 'range-hood') {
      el('rect', {
        x, y, width: w, height: d,
        fill: 'rgba(226, 232, 240, 0.65)',
        stroke: flags.selected ? '#b45309' : '#475569',
        'stroke-width': 0.55,
        'stroke-dasharray': '2.2 1.4',
      }, g);
      el('line', { x1: x, y1: y, x2: x + w, y2: y + d, stroke: '#64748b', 'stroke-width': 0.35 }, g);
      el('line', { x1: x + w, y1: y, x2: x, y2: y + d, stroke: '#64748b', 'stroke-width': 0.35 }, g);
    } else if (type === 'island') {
      const ov = Math.min(item.overhang || 0, d * 0.45);
      // Base rectangle
      el('rect', { x, y, width: w, height: d - ov, fill, stroke, 'stroke-width': strokeW, rx: 0.8 }, g);
      // Overhang seating zone
      if (ov > 0) {
        el('rect', {
          x, y: y + d - ov, width: w, height: ov,
          fill: 'url(#hatch-island-overhang)',
          stroke, 'stroke-width': 0.45,
        }, g);
        el('rect', { x, y, width: w, height: d, fill: 'none', stroke, 'stroke-width': strokeW, rx: 0.8 }, g);
      }
      // Subtle countertop inset line
      el('rect', { x: x + 1.2, y: y + 1.2, width: w - 2.4, height: Math.max(2, d - ov - 2.4), fill: 'none', stroke: 'rgba(51,65,85,0.2)', 'stroke-width': 0.35 }, g);
      // Stools along seating side
      const count = item.stools || 0;
      if (count > 0) {
        const spacing = w / (count + 1);
        for (let i = 1; i <= count; i++) {
          const sx = x + spacing * i;
          const sy = y + d + 5.2;
          el('circle', { cx: sx, cy: sy, r: 5.5, fill: '#fff', stroke: '#64748b', 'stroke-width': 0.5 }, g);
          el('circle', { cx: sx, cy: sy, r: 3.6, fill: 'none', stroke: '#cbd5e1', 'stroke-width': 0.35 }, g);
        }
      }
    } else if (type === 'countertop') {
      // Translucent countertop slab so base cabinets underneath stay visible
      el('rect', {
        x, y, width: w, height: d,
        fill, 'fill-opacity': 0.45,
        stroke: flags.selected ? '#b45309' : flags.outOfBounds ? '#c2410c' : '#475569',
        'stroke-width': flags.selected ? 0.9 : 0.65,
        rx: 0.5,
      }, g);
      el('line', {
        x1: x, y1: y + d - 1.5, x2: x + w, y2: y + d - 1.5,
        stroke: 'rgba(51,65,85,0.45)', 'stroke-width': 0.4, 'stroke-dasharray': '2 1.4',
        'pointer-events': 'none',
      }, g);
    } else if (type === 'stool') {
      el('circle', { cx: 0, cy: 0, r: Math.min(w, d) / 2, fill: '#fff', stroke, 'stroke-width': strokeW }, g);
      el('circle', { cx: 0, cy: 0, r: Math.min(w, d) / 2 - 2, fill: 'none', stroke: '#94a3b8', 'stroke-width': 0.35 }, g);
    } else {
      // Standard solid body
      el('rect', { x, y, width: w, height: d, fill, stroke, 'stroke-width': strokeW, rx: 0.5 }, g);
    }

    // Dining table chairs (18"×18" tucked 4" under edge, clamped to table width/depth)
    if (type === 'dining-table') {
      const { maxPerSide, maxEnds } = diningChairLimits(w, d);
      const sideCount = clamp(item.sideChairs ?? 0, 0, maxPerSide);
      const endCount = clamp(item.endChairs ?? 0, 0, maxEnds);
      const cw = 18;
      const cd = 18;
      const tuck = 4; // inches under table edge
      const drawChair = (cxL, cyL, cRot) => {
        const cg = el('g', { transform: `translate(${cxL}, ${cyL}) rotate(${cRot})`, 'pointer-events': 'none' }, g);
        el('rect', { x: -cw / 2, y: -cd / 2, width: cw, height: cd, rx: 2, fill: '#e5e1d8', stroke: '#475569', 'stroke-width': 0.55 }, cg);
        // Backrest bar along +Y (outer edge)
        el('rect', { x: -cw / 2 + 1, y: cd / 2 - 2.6, width: cw - 2, height: 2.6, rx: 1, fill: '#475569', opacity: 0.72 }, cg);
      };
      if (sideCount > 0) {
        const spacing = w / (sideCount + 1);
        for (let i = 1; i <= sideCount; i++) {
          const sx = -w / 2 + spacing * i;
          drawChair(sx, d / 2 + cd / 2 - tuck, 0);    // south edge
          drawChair(sx, -d / 2 - cd / 2 + tuck, 180); // north edge
        }
      }
      if (endCount >= 1) drawChair(-w / 2 - cd / 2 + tuck, 0, 90);  // west head
      if (endCount >= 2) drawChair(w / 2 + cd / 2 - tuck, 0, 270);  // east head
    }

    // Specific interior architectural symbols
    if (type === 'base-cabinet' || type === 'drawer-base' || type === 'trash-pullout') {
      el('line', { x1: x, y1: y + d - 2, x2: x + w, y2: y + d - 2, stroke: 'rgba(30,41,59,0.4)', 'stroke-width': 0.45 }, g);
      if (type === 'drawer-base') {
        el('line', { x1: x + 3, y1: y + d - 0.9, x2: x + w - 3, y2: y + d - 0.9, stroke: '#475569', 'stroke-width': 0.6 }, g);
      } else if (type === 'trash-pullout') {
        el('rect', { x: x + 3, y: y + 4, width: w - 6, height: d - 10, fill: 'none', stroke: '#64748b', 'stroke-width': 0.4, 'stroke-dasharray': '1.6 1.2' }, g);
      }
    } else if (type === 'corner-base') {
      el('path', {
        d: `M ${x} ${y + d} L ${x + w - 12} ${y + d} L ${x + w} ${y + d - 12} L ${x + w} ${y}`,
        fill: 'none', stroke: 'rgba(30,41,59,0.3)', 'stroke-width': 0.45, 'stroke-dasharray': '2 1.4',
      }, g);
      el('circle', { cx: -w * 0.1, cy: -d * 0.1, r: Math.min(w, d) * 0.25, fill: 'none', stroke: 'rgba(51,65,85,0.28)', 'stroke-width': 0.4, 'stroke-dasharray': '1.5 1.5' }, g);
    } else if (type === 'tall-pantry') {
      el('line', { x1: x, y1: y, x2: x + w, y2: y + d, stroke: 'rgba(30,41,59,0.28)', 'stroke-width': 0.45 }, g);
      el('line', { x1: x + w, y1: y, x2: x, y2: y + d, stroke: 'rgba(30,41,59,0.28)', 'stroke-width': 0.45 }, g);
      el('line', { x1: x, y1: y + d - 2.2, x2: x + w, y2: y + d - 2.2, stroke: '#334155', 'stroke-width': 0.6 }, g);
    } else if (type === 'sink-base' || type === 'sink-dropin') {
      const padX = Math.max(2, w * 0.1);
      const padT = type === 'sink-dropin' ? 2.5 : 3.2;
      const bw = w - padX * 2;
      const bd = d - padT - 3;
      // Outer rim
      el('rect', { x: x + padX - 0.8, y: y + padT - 0.8, width: bw + 1.6, height: bd + 1.6, rx: 2, fill: '#fff', stroke: '#475569', 'stroke-width': 0.45 }, g);
      if (w >= 28) {
        const bowlW = (bw - 1.6) / 2;
        el('rect', { x: x + padX, y: y + padT, width: bowlW, height: bd, rx: 1.5, fill: '#f1f5f9', stroke: '#64748b', 'stroke-width': 0.45 }, g);
        el('rect', { x: x + padX + bowlW + 1.6, y: y + padT, width: bowlW, height: bd, rx: 1.5, fill: '#f1f5f9', stroke: '#64748b', 'stroke-width': 0.45 }, g);
        el('circle', { cx: x + padX + bowlW / 2, cy: y + padT + bd / 2, r: 1.2, fill: '#94a3b8' }, g);
        el('circle', { cx: x + padX + bowlW + 1.6 + bowlW / 2, cy: y + padT + bd / 2, r: 1.2, fill: '#94a3b8' }, g);
      } else {
        el('rect', { x: x + padX, y: y + padT, width: bw, height: bd, rx: 1.5, fill: '#f1f5f9', stroke: '#64748b', 'stroke-width': 0.45 }, g);
        el('circle', { cx: 0, cy: y + padT + bd / 2, r: 1.2, fill: '#94a3b8' }, g);
      }
      // Faucet stem
      el('circle', { cx: 0, cy: y + 1.6, r: 0.9, fill: '#475569' }, g);
      el('line', { x1: 0, y1: y + 1.6, x2: 0, y2: y + 6.2, stroke: '#475569', 'stroke-width': 1, 'stroke-linecap': 'round' }, g);
    } else if (type === 'range' || type === 'cooktop-dropin') {
      // Front control strip for freestanding range
      if (type === 'range') {
        el('rect', { x, y: y + d - 2.6, width: w, height: 2.6, fill: '#94a3b8', stroke, 'stroke-width': 0.4 }, g);
      }
      const cols = w >= 34 ? 3 : 2;
      const areaD = type === 'range' ? d - 5.5 : d - 3;
      const bxPositions = cols === 3 ? [-w * 0.3, 0, w * 0.3] : [-w * 0.25, w * 0.25];
      const byPositions = [y + areaD * 0.33 + 1.2, y + areaD * 0.72 + 1.2];
      bxPositions.forEach((bx, ci) => {
        byPositions.forEach((by, ri) => {
          if (cols === 3 && ci === 1 && ri === 1) return; // 5-burner layout
          const r = (ci === 1 && cols === 3) ? 3.5 : (ri === 0 && ci === 0 ? 3.4 : 2.8);
          const cy = (cols === 3 && ci === 1) ? y + areaD * 0.52 + 1.2 : by;
          el('circle', { cx: bx, cy, r, fill: '#334155', stroke: '#1e293b', 'stroke-width': 0.4 }, g);
          el('circle', { cx: bx, cy, r: r * 0.5, fill: 'none', stroke: '#94a3b8', 'stroke-width': 0.3 }, g);
        });
      });
    } else if (type === 'fridge' || type === 'fridge-counter') {
      // Split doors front line
      el('line', { x1: x, y1: y + d - 4.2, x2: x + w, y2: y + d - 4.2, stroke: '#475569', 'stroke-width': 0.55 }, g);
      el('line', { x1: 0, y1: y + d - 4.2, x2: 0, y2: y + d, stroke: '#475569', 'stroke-width': 0.55 }, g);
      // Handles
      el('line', { x1: -2.2, y1: y + d + 0.6, x2: -2.2, y2: y + d - 0.8, stroke: '#1e293b', 'stroke-width': 1.1 }, g);
      el('line', { x1: 2.2, y1: y + d + 0.6, x2: 2.2, y2: y + d - 0.8, stroke: '#1e293b', 'stroke-width': 1.1 }, g);
      // Inner subtle X
      el('line', { x1: x + 2, y1: y + 2, x2: x + w - 2, y2: y + d - 6, stroke: 'rgba(71,85,105,0.22)', 'stroke-width': 0.4 }, g);
      el('line', { x1: x + w - 2, y1: y + 2, x2: x + 2, y2: y + d - 6, stroke: 'rgba(71,85,105,0.22)', 'stroke-width': 0.4 }, g);
    } else if (type === 'vanity-single' || type === 'vanity-double' || type === 'basin-dropin') {
      if (type !== 'basin-dropin') {
        el('line', { x1: x, y1: y + d - 1.8, x2: x + w, y2: y + d - 1.8, stroke: 'rgba(30,41,59,0.35)', 'stroke-width': 0.45 }, g);
      }
      const basins = type === 'vanity-double' ? [-w * 0.25, w * 0.25] : [0];
      const bw = type === 'vanity-double' ? Math.min(18, w * 0.34) : Math.min(19, w * 0.58);
      const bd = Math.min(13, d - 6);
      for (const bx of basins) {
        el('ellipse', { cx: bx, cy: 1.4, rx: bw / 2, ry: bd / 2, fill: '#f8fafc', stroke: '#475569', 'stroke-width': 0.5 }, g);
        el('circle', { cx: bx, cy: 1.6, r: 1.0, fill: '#94a3b8' }, g);
        el('circle', { cx: bx, cy: -d / 2 + 2.2, r: 0.8, fill: '#475569' }, g);
        el('line', { x1: bx, y1: -d / 2 + 2.2, x2: bx, y2: -bd / 2 + 2.4, stroke: '#475569', 'stroke-width': 0.85, 'stroke-linecap': 'round' }, g);
      }
    } else if (type === 'toilet' || type === 'toilet-wall') {
      if (type === 'toilet') {
        el('rect', { x: -w * 0.42, y: y + 1, width: w * 0.84, height: 8, rx: 1.5, fill: '#f8fafc', stroke, 'stroke-width': 0.55 }, g);
      }
      const bowlCy = type === 'toilet-wall' ? 1 : 5;
      el('ellipse', { cx: 0, cy: bowlCy, rx: w * 0.4, ry: d * 0.31, fill: '#ffffff', stroke, 'stroke-width': 0.55 }, g);
      el('ellipse', { cx: 0, cy: bowlCy, rx: w * 0.27, ry: d * 0.21, fill: '#f1f5f9', stroke: '#94a3b8', 'stroke-width': 0.4 }, g);
    } else if (type === 'bidet') {
      el('ellipse', { cx: 0, cy: 2, rx: w * 0.42, ry: d * 0.36, fill: '#ffffff', stroke, 'stroke-width': 0.55 }, g);
      el('ellipse', { cx: 0, cy: 2.5, rx: w * 0.28, ry: d * 0.23, fill: '#e0f2fe', stroke: '#64748b', 'stroke-width': 0.4 }, g);
      el('circle', { cx: 0, cy: y + 3.2, r: 0.9, fill: '#475569' }, g);
    } else if (type === 'shower-walkin') {
      // Slope lines to center drain + glass panel along front
      el('line', { x1: x + 1, y1: y + 1, x2: x + w - 1, y2: y + d - 1, stroke: 'rgba(14, 116, 144, 0.32)', 'stroke-width': 0.45 }, g);
      el('line', { x1: x + w - 1, y1: y + 1, x2: x + 1, y2: y + d - 1, stroke: 'rgba(14, 116, 144, 0.32)', 'stroke-width': 0.45 }, g);
      el('circle', { cx: 0, cy: 0, r: 1.8, fill: '#64748b', stroke: '#334155', 'stroke-width': 0.4 }, g);
      el('line', { x1: x, y1: y + d - 0.8, x2: x + w * 0.65, y2: y + d - 0.8, stroke: '#0284c7', 'stroke-width': 1.1 }, g);
      el('circle', { cx: 0, cy: y + 3.2, r: 1.2, fill: '#0284c7', opacity: 0.7 }, g);
    } else if (type === 'tub-alcove' || type === 'tub-freestanding') {
      const rx = type === 'tub-freestanding' ? d * 0.45 : 3;
      el('rect', { x: x + 2.5, y: y + 2.5, width: w - 5, height: d - 5, rx, fill: '#e0f2fe', stroke: '#475569', 'stroke-width': 0.5 }, g);
      el('circle', { cx: x + 7.5, cy: 0, r: 1.3, fill: '#64748b' }, g);
      el('circle', { cx: type === 'tub-freestanding' ? 0 : x + 2.2, cy: type === 'tub-freestanding' ? y + 1.5 : 0, r: 0.9, fill: '#475569' }, g);
    } else if (type === 'linen-tower') {
      el('line', { x1: x, y1: y, x2: x + w, y2: y + d, stroke: 'rgba(30,41,59,0.28)', 'stroke-width': 0.45 }, g);
      el('line', { x1: x + w, y1: y, x2: x, y2: y + d, stroke: 'rgba(30,41,59,0.28)', 'stroke-width': 0.45 }, g);
      el('line', { x1: x, y1: y + d - 2, x2: x + w, y2: y + d - 2, stroke: '#334155', 'stroke-width': 0.55 }, g);
    } else if (type === 'mirror' || type === 'medicine-cab') {
      el('rect', { x, y, width: w, height: d, fill: 'rgba(186, 230, 253, 0.5)', stroke: flags.selected ? '#b45309' : '#0284c7', 'stroke-width': 0.55 }, g);
      el('line', { x1: x + 2, y1: y + d, x2: x + 6, y2: y, stroke: '#0284c7', 'stroke-width': 0.35, opacity: 0.5 }, g);
    } else if (type === 'towel-bar') {
      el('line', { x1: x + 1, y1: 0, x2: x + w - 1, y2: 0, stroke: '#334155', 'stroke-width': 0.9, 'stroke-linecap': 'round' }, g);
    } else if (type === 'glass-partition') {
      el('rect', { x, y, width: w, height: d, fill: 'rgba(125, 211, 252, 0.55)', stroke: '#0284c7', 'stroke-width': 0.55 }, g);
    } else if (type === 'shower-bench') {
      el('line', { x1: x + 2, y1: y + d * 0.33, x2: x + w - 2, y2: y + d * 0.33, stroke: 'rgba(51,65,85,0.35)', 'stroke-width': 0.4 }, g);
      el('line', { x1: x + 2, y1: y + d * 0.66, x2: x + w - 2, y2: y + d * 0.66, stroke: 'rgba(51,65,85,0.35)', 'stroke-width': 0.4 }, g);
    } else if (type === 'dishwasher') {
      el('line', { x1: x, y1: y + d - 2.2, x2: x + w, y2: y + d - 2.2, stroke: '#475569', 'stroke-width': 0.5 }, g);
      el('line', { x1: x + 2, y1: y + 2, x2: x + w - 2, y2: y + d - 4, stroke: 'rgba(71,85,105,0.35)', 'stroke-width': 0.4, 'stroke-dasharray': '1.8 1.2' }, g);
      el('line', { x1: x + w - 2, y1: y + 2, x2: x + 2, y2: y + d - 4, stroke: 'rgba(71,85,105,0.35)', 'stroke-width': 0.4, 'stroke-dasharray': '1.8 1.2' }, g);
    } else if (type === 'wall-oven' || type === 'microwave' || type === 'oven-mw-stack') {
      el('rect', { x: x + 3, y: y + d - 2.4, width: w - 6, height: 1.5, fill: '#334155', rx: 0.3 }, g);
      el('rect', { x: x + 2.5, y: y + 3, width: w - 5, height: d - 7.5, fill: 'none', stroke: '#475569', 'stroke-width': 0.45 }, g);
      if (type === 'oven-mw-stack') {
        // Dashed inner frame + second handle bar indicating stacked microwave above wall oven
        el('rect', { x: x + 5, y: y + 5, width: w - 10, height: Math.max(4, d - 11.5), fill: 'none', stroke: '#475569', 'stroke-width': 0.38, 'stroke-dasharray': '1.6 1.2' }, g);
        el('line', { x1: x + 4.5, y1: y + d - 4.3, x2: x + w - 4.5, y2: y + d - 4.3, stroke: '#334155', 'stroke-width': 0.7 }, g);
      }
    } else if (type === 'wine-fridge') {
      el('line', { x1: x, y1: y + d - 2.2, x2: x + w, y2: y + d - 2.2, stroke: '#334155', 'stroke-width': 0.55 }, g);
      for (let i = -2; i <= 2; i++) {
        el('circle', { cx: i * 3.2, cy: -1, r: 1.1, fill: 'none', stroke: '#64748b', 'stroke-width': 0.35 }, g);
      }
    }

    // Readable upright label (counter-rotate so text never appears upside down)
    const labelY = type === 'island' ? -((item.overhang || 0) / 2) : type === 'countertop' ? (d / 2 - 4) : 0;
    const hideLabel = type === 'stool' || type === 'sink-dropin' || type === 'cooktop-dropin';
    if (!hideLabel) {
      const labelG = el('g', { transform: `translate(0, ${labelY}) rotate(${-item.rot})` }, g);
      const isTight = Math.min(w, d) < 16;
      const labelText = item.type === 'island' ? 'ISLAND' : item.short || '';
      const txt = el('text', {
        x: 0,
        y: isTight ? 1 : -1.1,
        'text-anchor': 'middle',
        'dominant-baseline': 'middle',
        'font-size': isTight ? 2.6 : Math.min(4.2, Math.max(2.9, Math.min(w, d) * 0.16)),
        'font-weight': '700',
        'font-family': 'var(--font-sans)',
        fill: (type === 'wall-cabinet' || type === 'wall-microwave') ? '#1e40af' : '#1e293b',
        'pointer-events': 'none',
        opacity: (type === 'range' || type === 'sink-base') ? 0.72 : 0.9,
      }, labelG);
      txt.textContent = labelText;

      if (!isTight) {
        const sub = el('text', {
          x: 0,
          y: 3.1,
          'text-anchor': 'middle',
          'dominant-baseline': 'middle',
          'font-size': 2.6,
          'font-family': 'var(--font-mono)',
          fill: (type === 'wall-cabinet' || type === 'wall-microwave') ? '#1d4ed8' : '#475569',
          'pointer-events': 'none',
          opacity: 0.85,
        }, labelG);
        sub.textContent = `${Math.round(w)}×${Math.round(d)}`;
      }
    }

    // Small front direction notch for non-obvious orientation
    if (flags.selected && type !== 'stool' && type !== 'dining-table') {
      el('path', {
        d: `M -2.2 ${y + d + 0.2} L 0 ${y + d + 2.4} L 2.2 ${y + d + 0.2}`,
        fill: '#b45309',
        'pointer-events': 'none',
      }, g);
    }
  }

  // ---- Main Render Pipeline ----
  function renderRoom() {
    layerRoom.innerHTML = '';
    const { w, d, wallT, labels } = state.room;
    const pts = getRoomPolygonPoints(state.room);
    const polyStr = pts.map(([px, py]) => `${px},${py}`).join(' ');

    // Subtle outer floor shadow
    el('polygon', {
      points: polyStr,
      fill: 'var(--bg-room)',
      stroke: 'none',
      filter: 'none',
    }, layerRoom);

    // Drafting grid inside room
    el('polygon', {
      points: polyStr,
      fill: 'url(#grid-major)',
      stroke: 'var(--wall-stroke)',
      'stroke-width': wallT,
      'stroke-linejoin': 'miter',
    }, layerRoom);

    // Re-stroke interior edge crisp
    el('polygon', {
      points: polyStr,
      fill: 'none',
      stroke: 'var(--wall-stroke-inner)',
      'stroke-width': 0.7,
    }, layerRoom);

    // Hatch notch area if L-shape
    const notch = getNotchRect(state.room);
    if (notch) {
      el('rect', {
        x: notch.x, y: notch.y, width: notch.w, height: notch.d,
        fill: 'url(#hatch-notch)',
        stroke: '#94a3b8',
        'stroke-width': 0.5,
        'stroke-dasharray': '2 2',
      }, layerRoom);
    }

    // Wall labels
    if (labels) {
      const addLabel = (tx, ty, text, rot = 0) => {
        if (!text) return;
        const t = el('text', {
          x: tx, y: ty,
          'text-anchor': 'middle',
          'dominant-baseline': 'middle',
          'font-size': 3.3,
          'font-weight': '600',
          'font-family': 'var(--font-sans)',
          fill: 'var(--wall-label)',
          'letter-spacing': '0.06em',
          transform: rot ? `rotate(${rot} ${tx} ${ty})` : undefined,
        }, layerRoom);
        t.textContent = text.toUpperCase();
      };
      addLabel(w / 2, -wallT - 6.5, labels.n);
      addLabel(w / 2, d + wallT + 6.5, labels.s);
      addLabel(-wallT - 6.5, d / 2, labels.w, -90);
      addLabel(w + wallT + 6.5, d / 2, labels.e, 90);
    }

    roomSummaryPill.textContent = `${formatDim(w)} × ${formatDim(d)}`;
  }

  function renderClearances() {
    layerClearance.innerHTML = '';
    if (!state.overlays.clearance) return;

    for (const item of state.items) {
      if (!item.clearance || item.layer !== 'base') continue;
      const g = el('g', {
        transform: `translate(${item.cx}, ${item.cy}) rotate(${item.rot})`,
        'pointer-events': 'none',
      }, layerClearance);
      const x = -item.w / 2;
      const y = item.d / 2;
      if (item.type === 'island') {
        // Dashed walkway clearance halo around island
        const c = 36;
        el('rect', {
          x: -item.w / 2 - c,
          y: -item.d / 2 - c,
          width: item.w + c * 2,
          height: item.d + c * 2,
          fill: 'rgba(251, 191, 36, 0.05)',
          stroke: 'rgba(251, 191, 36, 0.72)',
          'stroke-width': 0.65,
          'stroke-dasharray': '2.5 2',
          rx: 2,
        }, g);
      } else {
        const isWarm = item.type === 'fridge' || item.type === 'fridge-counter' || item.type === 'range';
        el('rect', {
          x, y,
          width: item.w,
          height: item.clearance,
          fill: isWarm ? 'rgba(251, 191, 36, 0.13)' : 'rgba(96, 165, 250, 0.14)',
          stroke: isWarm ? 'rgba(251, 191, 36, 0.68)' : 'rgba(96, 165, 250, 0.65)',
          'stroke-width': 0.6,
          'stroke-dasharray': '2 1.6',
        }, g);
        // Appliance door swing arc for fridge / dishwasher
        if (item.type === 'dishwasher') {
          el('path', {
            d: `M ${x} ${y} L ${x} ${y + 24} A 24 24 0 0 0 ${x + item.w} ${y + 24} L ${x + item.w} ${y}`,
            fill: 'none', stroke: 'rgba(147, 197, 253, 0.75)', 'stroke-width': 0.6,
          }, g);
        } else if (item.type === 'fridge' || item.type === 'fridge-counter') {
          const hw = item.w / 2;
          el('path', {
            d: `M ${x} ${y} A ${hw} ${hw} 0 0 0 ${x + hw} ${y + hw} M ${x + item.w} ${y} A ${hw} ${hw} 0 0 1 ${x + hw} ${y + hw}`,
            fill: 'none', stroke: 'rgba(251, 191, 36, 0.8)', 'stroke-width': 0.65,
          }, g);
        }
      }
    }
  }

  function renderItems(issues) {
    layerBase.innerHTML = '';
    layerCounter.innerHTML = '';
    layerFixtures.innerHTML = '';
    layerWallCabs.innerHTML = '';

    for (const item of state.items) {
      if (item.layer === 'wall' && !state.overlays.wallCabs) continue;
      const targetLayer = item.layer === 'wall'
        ? layerWallCabs
        : item.layer === 'fixture'
          ? layerFixtures
          : item.layer === 'counter'
            ? layerCounter
            : layerBase;
      const g = el('g', {
        class: 'kitchen-item',
        'data-id': item.id,
        transform: `translate(${item.cx}, ${item.cy}) rotate(${item.rot})`,
      }, targetLayer);

      const flags = {
        selected: isItemSelected(item.id),
        colliding: issues.collidingIds.has(item.id),
        outOfBounds: issues.outOfBoundsIds.has(item.id),
      };
      renderItemGraphic(g, item, flags);
    }
  }

  function renderOpenings() {
    layerOpenings.innerHTML = '';
    const { w: rw, d: rd, wallT } = state.room;

    for (const op of state.openings) {
      const selected = state.selectedKind === 'opening' && state.selectedId === op.id;
      const isHoriz = op.wall === 'n' || op.wall === 's';
      const maxLen = isHoriz ? rw : rd;
      const ow = clamp(op.w || 32, 16, maxLen);
      const offset = clamp(op.offset || 0, 0, maxLen - ow);
      let x = 0, y = 0, rot = 0;
      if (op.wall === 'n') { x = offset; y = 0; rot = 0; }
      if (op.wall === 's') { x = offset; y = rd; rot = 180; }
      if (op.wall === 'w') { x = 0; y = offset; rot = 270; }
      if (op.wall === 'e') { x = rw; y = offset; rot = 90; }

      const cx = isHoriz ? x + ow / 2 : x;
      const cy = isHoriz ? y : y + ow / 2;

      const g = el('g', {
        class: 'wall-opening',
        'data-id': op.id,
        transform: `translate(${cx}, ${cy}) rotate(${rot})`,
      }, layerOpenings);

      // Erase wall segment
      el('rect', {
        x: -ow / 2,
        y: -wallT / 2 - 0.5,
        width: ow,
        height: wallT + 1,
        fill: 'var(--bg-room)',
        stroke: selected ? '#b45309' : 'none',
        'stroke-width': selected ? 0.8 : 0,
      }, g);

      if (op.type === 'opening-window') {
        el('line', { x1: -ow / 2, y1: -wallT / 2, x2: ow / 2, y2: -wallT / 2, stroke: 'var(--wall-stroke)', 'stroke-width': 0.7 }, g);
        el('line', { x1: -ow / 2, y1: wallT / 2, x2: ow / 2, y2: wallT / 2, stroke: 'var(--wall-stroke)', 'stroke-width': 0.7 }, g);
        el('rect', { x: -ow / 2, y: -1.1, width: ow, height: 2.2, fill: '#bae6fd', stroke: '#0284c7', 'stroke-width': 0.55 }, g);
      } else if (op.type === 'opening-slider') {
        el('rect', { x: -ow / 2, y: -1.4, width: ow / 2 + 1, height: 1.4, fill: '#bae6fd', stroke: '#0369a1', 'stroke-width': 0.5 }, g);
        el('rect', { x: -1, y: 0, width: ow / 2 + 1, height: 1.4, fill: '#e0f2fe', stroke: '#0369a1', 'stroke-width': 0.5 }, g);
      } else if (op.type === 'opening-door') {
        const leftHinge = (op.swing || 'in-left').includes('left');
        const hx = leftHinge ? -ow / 2 : ow / 2;
        const dir = leftHinge ? 1 : -1;
        // Door leaf swinging inward (+Y in local rotated frame)
        el('line', { x1: hx, y1: 0, x2: hx, y2: ow * 0.92, stroke: selected ? '#b45309' : '#334155', 'stroke-width': 1.2 }, g);
        el('path', {
          d: `M ${hx + dir * ow * 0.92} 0 A ${ow * 0.92} ${ow * 0.92} 0 0 ${leftHinge ? 1 : 0} ${hx} ${ow * 0.92}`,
          fill: 'none', stroke: selected ? '#b45309' : '#64748b', 'stroke-width': 0.55, 'stroke-dasharray': '1.8 1.2',
        }, g);
      } else {
        // Open passway / archway
        el('line', { x1: -ow / 2, y1: -wallT / 2, x2: -ow / 2, y2: wallT / 2, stroke: 'var(--wall-stroke)', 'stroke-width': 0.9 }, g);
        el('line', { x1: ow / 2, y1: -wallT / 2, x2: ow / 2, y2: wallT / 2, stroke: 'var(--wall-stroke)', 'stroke-width': 0.9 }, g);
        el('line', { x1: -ow / 2, y1: 0, x2: ow / 2, y2: 0, stroke: '#94a3b8', 'stroke-width': 0.5, 'stroke-dasharray': '2 1.8' }, g);
      }
    }
  }

  function renderWorkTriangle(tri) {
    layerTriangle.innerHTML = '';
    if (state.roomType === 'bathroom') return;
    if (!tri) {
      workTriangleBadge.textContent = 'Triangle: place sink, range, fridge';
      workTriangleBadge.className = 'status-pill';
      return;
    }
    const okClass = tri.ok ? 'is-ok' : 'is-warn';
    workTriangleBadge.textContent = `Triangle: ${formatDim(tri.total)}${tri.ok ? ' ✓' : ' (ideal 12\'–26\')'}`;
    workTriangleBadge.className = `status-pill ${okClass}`;

    if (!state.overlays.triangle) return;
    const color = tri.ok ? '#15803d' : '#c2410c';
    const { sink, range, fridge } = tri;
    const pts = `${sink.cx},${sink.cy} ${range.cx},${range.cy} ${fridge.cx},${fridge.cy}`;
    el('polygon', {
      points: pts,
      fill: tri.ok ? 'rgba(21, 128, 61, 0.05)' : 'rgba(194, 65, 12, 0.06)',
      stroke: color,
      'stroke-width': 0.7,
      'stroke-dasharray': '3 2',
      'pointer-events': 'none',
    }, layerTriangle);

    const drawLeg = (a, b, len) => {
      const mx = (a.cx + b.cx) / 2;
      const my = (a.cy + b.cy) / 2;
      const legOk = len >= 48 && len <= 108;
      const pillW = 18;
      el('rect', {
        x: mx - pillW / 2, y: my - 3.6, width: pillW, height: 7.2, rx: 3.6,
        fill: 'rgba(255,255,255,0.92)',
        stroke: legOk ? '#15803d' : '#c2410c',
        'stroke-width': 0.45,
        'pointer-events': 'none',
      }, layerTriangle);
      const t = el('text', {
        x: mx, y: my + 0.3,
        'text-anchor': 'middle', 'dominant-baseline': 'middle',
        'font-size': 3.2, 'font-weight': '700', 'font-family': 'var(--font-mono)',
        fill: legOk ? '#15803d' : '#c2410c',
        'pointer-events': 'none',
      }, layerTriangle);
      t.textContent = formatDim(len);
    };

    drawLeg(sink, range, tri.sr);
    drawLeg(sink, fridge, tri.sf);
    drawLeg(range, fridge, tri.rf);
    [sink, range, fridge].forEach((n) => {
      el('circle', { cx: n.cx, cy: n.cy, r: 2.1, fill: color, stroke: '#fff', 'stroke-width': 0.6, 'pointer-events': 'none' }, layerTriangle);
    });
  }

  function renderGuides() {
    layerGuides.innerHTML = '';
    for (const g of activeGuides) {
      if (g.axis === 'x') {
        el('line', { x1: g.pos, y1: -10, x2: g.pos, y2: state.room.d + 10, stroke: '#b45309', 'stroke-width': 0.45, 'stroke-dasharray': '2 1.6', 'pointer-events': 'none' }, layerGuides);
      } else {
        el('line', { x1: -10, y1: g.pos, x2: state.room.w + 10, y2: g.pos, stroke: '#b45309', 'stroke-width': 0.45, 'stroke-dasharray': '2 1.6', 'pointer-events': 'none' }, layerGuides);
      }
    }
  }

  function renderDimensions() {
    layerDims.innerHTML = '';
    if (!state.overlays.dims) return;
    const { w, d, wallT } = state.room;
    const off = wallT + 14;

    // Top overall width dimension line
    el('line', { x1: 0, y1: -off, x2: w, y2: -off, stroke: 'var(--dim-color)', 'stroke-width': 0.45, 'marker-start': 'url(#dim-arrow-start)', 'marker-end': 'url(#dim-arrow-end)' }, layerDims);
    el('line', { x1: 0, y1: -wallT - 1, x2: 0, y2: -off - 2.5, stroke: 'var(--dim-color)', 'stroke-width': 0.3 }, layerDims);
    el('line', { x1: w, y1: -wallT - 1, x2: w, y2: -off - 2.5, stroke: 'var(--dim-color)', 'stroke-width': 0.3 }, layerDims);
    const wPill = el('rect', { x: w / 2 - 14, y: -off - 3.6, width: 28, height: 7.2, rx: 2, fill: 'var(--bg-canvas)' }, layerDims);
    wPill.setAttribute('opacity', '0.95');
    const wt = el('text', { x: w / 2, y: -off + 0.3, 'text-anchor': 'middle', 'dominant-baseline': 'middle', 'font-size': 4.1, 'font-weight': '700', 'font-family': 'var(--font-mono)', fill: 'var(--dim-text)' }, layerDims);
    wt.textContent = formatDim(w);

    // Left overall depth dimension line
    el('line', { x1: -off, y1: 0, x2: -off, y2: d, stroke: 'var(--dim-color)', 'stroke-width': 0.45, 'marker-start': 'url(#dim-arrow-start)', 'marker-end': 'url(#dim-arrow-end)' }, layerDims);
    el('line', { x1: -wallT - 1, y1: 0, x2: -off - 2.5, y2: 0, stroke: 'var(--dim-color)', 'stroke-width': 0.3 }, layerDims);
    el('line', { x1: -wallT - 1, y1: d, x2: -off - 2.5, y2: d, stroke: 'var(--dim-color)', 'stroke-width': 0.3 }, layerDims);
    el('rect', { x: -off - 3.6, y: d / 2 - 14, width: 7.2, height: 28, rx: 2, fill: 'var(--bg-canvas)' }, layerDims);
    const dt = el('text', {
      x: -off + 0.2, y: d / 2,
      'text-anchor': 'middle', 'dominant-baseline': 'middle',
      'font-size': 4.1, 'font-weight': '700', 'font-family': 'var(--font-mono)', fill: 'var(--dim-text)',
      transform: `rotate(-90 ${-off + 0.2} ${d / 2})`,
    }, layerDims);
    dt.textContent = formatDim(d);

    // Selected item distance callouts to walls
    if (state.selectedKind === 'item' && state.selectedId) {
      const sel = getSelected();
      if (!sel) return;
      const b = itemBox(sel);
      const drawGap = (x1, y1, x2, y2, gapVal) => {
        if (gapVal < 1) return;
        el('line', { x1, y1, x2, y2, stroke: '#b45309', 'stroke-width': 0.45, 'stroke-dasharray': '1.6 1.2', 'pointer-events': 'none' }, layerDims);
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        el('rect', { x: mx - 8.5, y: my - 2.8, width: 17, height: 5.6, rx: 2, fill: '#fef3c7', stroke: '#b45309', 'stroke-width': 0.3, 'pointer-events': 'none' }, layerDims);
        const t = el('text', { x: mx, y: my + 0.2, 'text-anchor': 'middle', 'dominant-baseline': 'middle', 'font-size': 2.8, 'font-weight': '700', 'font-family': 'var(--font-mono)', fill: '#92400e', 'pointer-events': 'none' }, layerDims);
        t.textContent = formatDim(gapVal);
      };
      drawGap(0, b.cy, b.x, b.cy, b.x);
      drawGap(b.x2, b.cy, w, b.cy, w - b.x2);
      drawGap(b.cx, 0, b.cx, b.y, b.y);
      drawGap(b.cx, b.y2, b.cx, d, d - b.y2);
    }
  }

  function renderSelectionOverlay() {
    layerSelection.innerHTML = '';

    // Multi-selection outlines + combined bounding box
    if (state.selectedKind === 'multi') {
      const group = getSelectedItems();
      if (group.length >= 2) {
        for (const item of group) {
          const g = el('g', { transform: `translate(${item.cx}, ${item.cy}) rotate(${item.rot})` }, layerSelection);
          el('rect', {
            x: -item.w / 2 - 0.7, y: -item.d / 2 - 0.7,
            width: item.w + 1.4, height: item.d + 1.4,
            fill: 'rgba(217, 119, 6, 0.12)', stroke: '#f59e0b', 'stroke-width': 0.75,
            'pointer-events': 'none',
          }, g);
        }
        const gb = getGroupBounds(group);
        el('rect', {
          x: gb.x - 1.5, y: gb.y - 1.5,
          width: gb.w + 3, height: gb.d + 3,
          fill: 'none', stroke: '#fbbf24', 'stroke-width': 0.85,
          'stroke-dasharray': '3 1.8', 'pointer-events': 'none',
        }, layerSelection);
        const tag = `${group.length} items · ${formatDim(gb.w)} × ${formatDim(gb.d)}`;
        const pw = Math.max(26, tag.length * 2.1 + 6);
        el('rect', {
          x: gb.cx - pw / 2, y: gb.y - 8.5, width: pw, height: 6, rx: 3,
          fill: '#181c22', stroke: '#fbbf24', 'stroke-width': 0.45,
          'pointer-events': 'none',
        }, layerSelection);
        const t = el('text', {
          x: gb.cx, y: gb.y - 5.3,
          'text-anchor': 'middle', 'dominant-baseline': 'middle',
          'font-size': 2.8, 'font-weight': '700', 'font-family': 'var(--font-mono)',
          fill: '#fde68a', 'pointer-events': 'none',
        }, layerSelection);
        t.textContent = tag;
      }
    } else if (state.selectedKind === 'item' && state.selectedId) {
      const item = getSelected();
      if (item) {
        const g = el('g', { transform: `translate(${item.cx}, ${item.cy}) rotate(${item.rot})` }, layerSelection);
        el('rect', {
          x: -item.w / 2 - 0.8, y: -item.d / 2 - 0.8,
          width: item.w + 1.6, height: item.d + 1.6,
          fill: 'none', stroke: '#b45309', 'stroke-width': 0.8,
          'stroke-dasharray': '2.4 1.2', 'pointer-events': 'none',
        }, g);

        if (item.resizable) {
          const hs = isCoarsePointer ? 5.6 : 3.2;
          const handles = [
            { hx: item.w / 2, hy: 0, mode: 'e', cls: 'resize-handle-ew' },
            { hx: -item.w / 2, hy: 0, mode: 'w', cls: 'resize-handle-ew' },
            { hx: 0, hy: item.d / 2, mode: 's', cls: 'resize-handle-ns' },
            { hx: 0, hy: -item.d / 2, mode: 'n', cls: 'resize-handle-ns' },
            { hx: item.w / 2, hy: item.d / 2, mode: 'se', cls: 'resize-handle' },
          ];
          for (const h of handles) {
            el('rect', {
              x: h.hx - hs / 2, y: h.hy - hs / 2, width: hs, height: hs,
              rx: 0.7, fill: '#fff', stroke: '#b45309', 'stroke-width': 0.7,
              class: h.cls,
              'data-resize': h.mode,
              'data-id': item.id,
            }, g);
          }
        }
      }
    }

    // Active drag-marquee selection rectangle
    if (selector.marquee) {
      const m = selector.marquee;
      const mx = Math.min(m.x1, m.x2);
      const my = Math.min(m.y1, m.y2);
      const mw = Math.abs(m.x2 - m.x1);
      const mh = Math.abs(m.y2 - m.y1);
      el('rect', {
        x: mx, y: my, width: mw, height: mh,
        fill: 'rgba(217, 119, 6, 0.14)',
        stroke: '#fbbf24',
        'stroke-width': 0.7,
        'stroke-dasharray': '2.4 1.6',
        'pointer-events': 'none',
      }, layerSelection);
    }
  }

  function renderAlerts(issues) {
    canvasAlerts.innerHTML = '';
    if (ruler.active) {
      const d = document.createElement('div');
      d.className = 'alert-pill is-ruler';
      if (ruler.a && ruler.b) {
        const dx = Math.abs(ruler.b.x - ruler.a.x);
        const dy = Math.abs(ruler.b.y - ruler.a.y);
        const dist = Math.hypot(dx, dy);
        const angle = Math.round((Math.atan2(dy, dx) * 180) / Math.PI * 10) / 10;
        const details = (dx >= 0.5 && dy >= 0.5)
          ? `  (ΔX ${formatDim(dx)} · ΔY ${formatDim(dy)} · ${angle}°)`
          : '';
        const span = document.createElement('span');
        span.textContent = `Ruler: ${formatDim(dist)}${details}`;
        d.appendChild(span);
        const clr = document.createElement('button');
        clr.type = 'button';
        clr.className = 'ruler-clear-btn';
        clr.textContent = 'Clear';
        clr.addEventListener('click', () => {
          ruler.a = null;
          ruler.b = null;
          ruler.pinned = false;
          ruler.dragging = null;
          renderCanvas();
        });
        d.appendChild(clr);
      } else {
        d.textContent = ruler.a
          ? 'Ruler — click/tap second point (Shift locks axis)'
          : 'Ruler — click or drag two points (M / Esc to exit)';
      }
      canvasAlerts.appendChild(d);
      return;
    }
    if (selector.active) {
      const d = document.createElement('div');
      d.className = 'alert-pill is-select';
      const count = getSelectedItems().length;
      const span = document.createElement('span');
      span.textContent = count > 1
        ? `${count} items selected — drag any to move together (Shift adds)`
        : 'Select — drag a box or Shift+click items (S / Esc to exit)';
      d.appendChild(span);
      if (count > 0) {
        const clr = document.createElement('button');
        clr.type = 'button';
        clr.className = 'ruler-clear-btn';
        clr.style.color = '#fde68a';
        clr.style.borderColor = 'rgba(251, 191, 36, 0.45)';
        clr.textContent = 'Clear';
        clr.addEventListener('click', () => { clearSelection(); renderAll(); });
        d.appendChild(clr);
      }
      canvasAlerts.appendChild(d);
      return;
    }
    if (issues.ruleWarnings && issues.ruleWarnings.length > 0) {
      const d = document.createElement('div');
      d.className = 'alert-pill is-warn';
      d.textContent = issues.ruleWarnings[0];
      canvasAlerts.appendChild(d);
    } else if (issues.collidingIds.size > 0) {
      const d = document.createElement('div');
      d.className = 'alert-pill is-error';
      d.textContent = `${issues.collidingIds.size} overlapping item${issues.collidingIds.size > 1 ? 's' : ''} — adjust placement`;
      canvasAlerts.appendChild(d);
    } else if (issues.outOfBoundsIds.size > 0) {
      const d = document.createElement('div');
      d.className = 'alert-pill is-warn';
      d.textContent = 'Item extends outside room walls';
      canvasAlerts.appendChild(d);
    } else if (issues.tightAisles.length > 0) {
      const tightest = issues.tightAisles.reduce((m, cur) => (cur.gap < m.gap ? cur : m));
      const d = document.createElement('div');
      d.className = 'alert-pill is-warn';
      d.textContent = `Tight walkway: ${formatDim(tightest.gap)} (recommend 36"–42")`;
      canvasAlerts.appendChild(d);
    }
  }

  // ---- Ruler / Tape Measure Tool ----
  function setRulerActive(on) {
    ruler.active = !!on;
    if (ruler.active && selector.active) setSelectToolActive(false);
    if (btnToolRuler) {
      btnToolRuler.classList.toggle('is-active', ruler.active);
      btnToolRuler.setAttribute('aria-pressed', String(ruler.active));
    }
    svg.classList.toggle('is-ruler', ruler.active);
    if (!ruler.active) {
      ruler.a = null;
      ruler.b = null;
      ruler.pinned = false;
      ruler.dragging = null;
      ruler.downPos = null;
    } else {
      // Deselect items so ruler feels crisp & distraction-free
      state.selectedId = null;
      state.selectedKind = null;
    }
    renderAll();
  }

  function snapRulerPoint(rx, ry, anchor = null, lockAxis = false) {
    let px = rx;
    let py = ry;
    if (anchor && lockAxis) {
      if (Math.abs(rx - anchor.x) >= Math.abs(ry - anchor.y)) py = anchor.y;
      else px = anchor.x;
    }

    const thresh = 4.5;
    const { w, d } = state.room;
    const candidates = [
      [0, 0], [w, 0], [w, d], [0, d],
    ];
    const notch = getNotchRect(state.room);
    if (notch) {
      candidates.push(
        [notch.x, notch.y],
        [notch.x + notch.w, notch.y],
        [notch.x + notch.w, notch.y + notch.d],
        [notch.x, notch.y + notch.d],
      );
    }
    for (const it of state.items) {
      if (it.layer === 'wall' && !state.overlays.wallCabs) continue;
      const b = itemBox(it);
      candidates.push(
        [b.x, b.y], [b.x2, b.y], [b.x2, b.y2], [b.x, b.y2],
        [b.cx, b.y], [b.cx, b.y2], [b.x, b.cy], [b.x2, b.cy],
      );
    }

    let bestDist = thresh;
    let bestPt = null;
    for (const [cx, cy] of candidates) {
      if (anchor && lockAxis) {
        // Respect axis lock when snapping to corners
        const aligned = (py === anchor.y && Math.abs(cy - anchor.y) < 0.5)
          || (px === anchor.x && Math.abs(cx - anchor.x) < 0.5);
        if (!aligned) continue;
      }
      const dist = Math.hypot(px - cx, py - cy);
      if (dist < bestDist) {
        bestDist = dist;
        bestPt = [cx, cy];
      }
    }
    if (bestPt) return { x: bestPt[0], y: bestPt[1], snapped: true };

    // Soft-snap to room walls if not snapped to a corner
    let snappedWall = false;
    if (!(anchor && lockAxis && py === anchor.y)) {
      if (Math.abs(py) < thresh) { py = 0; snappedWall = true; }
      else if (Math.abs(py - d) < thresh) { py = d; snappedWall = true; }
    }
    if (!(anchor && lockAxis && px === anchor.x)) {
      if (Math.abs(px) < thresh) { px = 0; snappedWall = true; }
      else if (Math.abs(px - w) < thresh) { px = w; snappedWall = true; }
    }
    if (snappedWall) return { x: px, y: py, snapped: true };

    // Fall back to grid snap (respecting axis lock)
    const sx = (anchor && lockAxis && px === anchor.x) ? anchor.x : snapValue(px);
    const sy = (anchor && lockAxis && py === anchor.y) ? anchor.y : snapValue(py);
    return { x: sx, y: sy, snapped: false };
  }

  function renderRuler() {
    if (!layerRuler) return;
    layerRuler.innerHTML = '';
    if (!ruler.active || !ruler.a) return;

    const a = ruler.a;
    const b = ruler.b;
    const drawEnd = (pt, id) => {
      if (pt.snapped) {
        el('circle', {
          cx: pt.x, cy: pt.y, r: 3.4,
          fill: 'none', stroke: '#5eead4', 'stroke-width': 0.55,
          'pointer-events': 'none',
        }, layerRuler);
      }
      el('circle', {
        cx: pt.x, cy: pt.y, r: isCoarsePointer ? 3.2 : 2.1,
        fill: '#0d9488', stroke: '#f0fdfa', 'stroke-width': 0.65,
        class: ruler.pinned ? 'ruler-handle' : undefined,
        'data-ruler-end': id,
      }, layerRuler);
    };

    if (!b) {
      drawEnd(a, 'a');
      return;
    }

    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);

    // Subtle right-triangle ΔX / ΔY legs for diagonal measurements
    if (Math.abs(dx) >= 1 && Math.abs(dy) >= 1) {
      const cornerX = b.x;
      const cornerY = a.y;
      el('line', {
        x1: a.x, y1: a.y, x2: cornerX, y2: cornerY,
        stroke: 'rgba(94, 234, 212, 0.55)', 'stroke-width': 0.45,
        'stroke-dasharray': '2 1.6', 'pointer-events': 'none',
      }, layerRuler);
      el('line', {
        x1: cornerX, y1: cornerY, x2: b.x, y2: b.y,
        stroke: 'rgba(94, 234, 212, 0.55)', 'stroke-width': 0.45,
        'stroke-dasharray': '2 1.6', 'pointer-events': 'none',
      }, layerRuler);

      const drawSubPill = (px, py, label) => {
        const pw = Math.max(15, label.length * 2.15 + 4);
        el('rect', {
          x: px - pw / 2, y: py - 2.6, width: pw, height: 5.2, rx: 2.6,
          fill: 'rgba(15, 23, 42, 0.88)', stroke: 'rgba(94, 234, 212, 0.45)', 'stroke-width': 0.35,
          'pointer-events': 'none',
        }, layerRuler);
        const t = el('text', {
          x: px, y: py + 0.25,
          'text-anchor': 'middle', 'dominant-baseline': 'middle',
          'font-size': 2.7, 'font-weight': '600', 'font-family': 'var(--font-mono)',
          fill: '#99f6e4', 'pointer-events': 'none',
        }, layerRuler);
        t.textContent = label;
      };
      drawSubPill((a.x + cornerX) / 2, cornerY + (dy >= 0 ? -4.2 : 4.2), `ΔX ${formatDim(Math.abs(dx))}`);
      drawSubPill(cornerX + (dx >= 0 ? 10 : -10), (cornerY + b.y) / 2, `ΔY ${formatDim(Math.abs(dy))}`);
    }

    // Crisp outer halo + main measurement line
    el('line', {
      x1: a.x, y1: a.y, x2: b.x, y2: b.y,
      stroke: 'rgba(15, 23, 42, 0.72)', 'stroke-width': 1.7,
      'stroke-linecap': 'round', 'pointer-events': 'none',
    }, layerRuler);
    el('line', {
      x1: a.x, y1: a.y, x2: b.x, y2: b.y,
      stroke: '#2dd4bf', 'stroke-width': 0.85,
      'stroke-linecap': 'round', 'pointer-events': 'none',
    }, layerRuler);

    // Perpendicular architectural tick marks at endpoints
    if (dist > 1) {
      const nx = -dy / dist;
      const ny = dx / dist;
      const tick = 3.2;
      el('line', {
        x1: a.x - nx * tick, y1: a.y - ny * tick, x2: a.x + nx * tick, y2: a.y + ny * tick,
        stroke: '#5eead4', 'stroke-width': 0.65, 'pointer-events': 'none',
      }, layerRuler);
      el('line', {
        x1: b.x - nx * tick, y1: b.y - ny * tick, x2: b.x + nx * tick, y2: b.y + ny * tick,
        stroke: '#5eead4', 'stroke-width': 0.65, 'pointer-events': 'none',
      }, layerRuler);
    }

    // Primary straight-line distance pill
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const label = formatDim(dist);
    const pw = Math.max(19, label.length * 2.5 + 6);
    el('rect', {
      x: mx - pw / 2, y: my - 3.9, width: pw, height: 7.8, rx: 3.9,
      fill: '#0f172a', stroke: '#2dd4bf', 'stroke-width': 0.6,
      'pointer-events': 'none',
    }, layerRuler);
    const txt = el('text', {
      x: mx, y: my + 0.3,
      'text-anchor': 'middle', 'dominant-baseline': 'middle',
      'font-size': 3.6, 'font-weight': '700', 'font-family': 'var(--font-mono)',
      fill: '#f0fdfa', 'pointer-events': 'none',
    }, layerRuler);
    txt.textContent = label;

    drawEnd(a, 'a');
    drawEnd(b, 'b');
  }

  function renderCanvas() {
    const issues = computeIssues();
    const tri = computeWorkTriangle();
    renderRoom();
    renderClearances();
    renderItems(issues);
    renderOpenings();
    renderWorkTriangle(tri);
    renderGuides();
    renderDimensions();
    renderSelectionOverlay();
    renderRuler();
    renderAlerts(issues);
    return { issues, tri };
  }

  // ---- Catalog UI ----
  function renderCategoryTabs() {
    categoryTabs.innerHTML = '';
    for (const cat of getCategoriesForType()) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `cat-tab${state.activeCategory === cat.id ? ' is-active' : ''}`;
      b.role = 'tab';
      b.setAttribute('aria-selected', state.activeCategory === cat.id ? 'true' : 'false');
      b.textContent = cat.label;
      b.addEventListener('click', () => {
        state.activeCategory = cat.id;
        renderCategoryTabs();
        renderCatalog();
      });
      categoryTabs.appendChild(b);
    }
  }

  function makeCatalogThumbSvg(spec) {
    const wrap = document.createElementNS(SVG_NS, 'svg');
    wrap.setAttribute('viewBox', '-28 -20 56 40');
    wrap.setAttribute('width', '56');
    wrap.setAttribute('height', '36');
    wrap.setAttribute('aria-hidden', 'true');

    if (spec.layer === 'opening') {
      el('line', { x1: -22, y1: 0, x2: 22, y2: 0, stroke: 'var(--wall-stroke)', 'stroke-width': 4 }, wrap);
      el('line', { x1: -12, y1: 0, x2: 12, y2: 0, stroke: 'var(--bg-surface)', 'stroke-width': 4.4 }, wrap);
      if (spec.type === 'opening-window') {
        el('rect', { x: -12, y: -1.5, width: 24, height: 3, fill: '#bae6fd', stroke: '#0284c7', 'stroke-width': 0.8 }, wrap);
      } else if (spec.type === 'opening-slider') {
        el('rect', { x: -12, y: -2, width: 13, height: 2, fill: '#bae6fd', stroke: '#0369a1', 'stroke-width': 0.7 }, wrap);
        el('rect', { x: -1, y: 0, width: 13, height: 2, fill: '#e0f2fe', stroke: '#0369a1', 'stroke-width': 0.7 }, wrap);
      } else if (spec.type === 'opening-door') {
        el('line', { x1: -10, y1: 0, x2: -10, y2: 16, stroke: '#334155', 'stroke-width': 1.8 }, wrap);
        el('path', { d: 'M 6 0 A 16 16 0 0 1 -10 16', fill: 'none', stroke: '#64748b', 'stroke-width': 1, 'stroke-dasharray': '2 1.5' }, wrap);
      } else {
        el('line', { x1: -12, y1: 0, x2: 12, y2: 0, stroke: '#94a3b8', 'stroke-width': 1, 'stroke-dasharray': '2.5 2' }, wrap);
      }
      return wrap;
    }

    const scale = Math.min(44 / Math.max(spec.w, 12), 28 / Math.max(spec.d, 12));
    const g = el('g', { transform: `scale(${scale})` }, wrap);
    renderItemGraphic(g, { ...spec, rot: 0, stools: spec.stools ? Math.min(spec.stools, 3) : 0 }, {});
    return wrap;
  }

  function renderCatalog() {
    catalogList.innerHTML = '';
    const q = state.searchQuery.trim().toLowerCase();
    const filtered = getCatalogForType().filter((item) => {
      if (state.activeCategory !== 'all' && item.category !== state.activeCategory) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.short.toLowerCase().includes(q)) return false;
      return true;
    });

    if (filtered.length === 0) {
      const p = document.createElement('p');
      p.className = 'field-help';
      p.textContent = 'No matching items.';
      catalogList.appendChild(p);
      return;
    }

    const groups = new Map();
    const catLabels = {
      base: 'Base Cabinets',
      upper: 'Upper / Wall Cabinets',
      appliances: 'Appliances',
      island: 'Island & Fixtures',
      vanities: 'Vanities & Basins',
      wet: 'Showers & Tubs',
      toilet: 'Toilets & Bidets',
      storage: 'Storage',
      wall: 'Mirrors & Wall',
      openings: 'Doors & Windows',
    };
    for (const item of filtered) {
      if (!groups.has(item.category)) groups.set(item.category, []);
      groups.get(item.category).push(item);
    }

    for (const [cat, list] of groups.entries()) {
      const section = document.createElement('div');
      const h = document.createElement('h3');
      h.className = 'catalog-section-title';
      h.textContent = catLabels[cat] || cat;
      section.appendChild(h);

      const grid = document.createElement('div');
      grid.className = 'catalog-grid';
      for (const spec of list) {
        const card = document.createElement('div');
        card.className = 'catalog-card';
        card.setAttribute('role', 'button');
        card.setAttribute('tabindex', '0');
        card.setAttribute('aria-label', `Add ${spec.name}`);

        const thumb = document.createElement('div');
        thumb.className = 'catalog-thumb';
        thumb.appendChild(makeCatalogThumbSvg(spec));

        const name = document.createElement('div');
        name.className = 'catalog-name';
        name.textContent = spec.name;

        const dims = document.createElement('div');
        dims.className = 'catalog-dims';
        dims.textContent = spec.layer === 'opening' ? `${formatDim(spec.w)} wide` : `${Math.round(spec.w)}" × ${Math.round(spec.d)}"`;

        card.append(thumb, name, dims);
        attachCatalogDrag(card, spec);
        card.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            addFromCatalogAtCenter(spec);
          }
        });
        grid.appendChild(card);
      }
      section.appendChild(grid);
      catalogList.appendChild(section);
    }
  }

  function addFromCatalogAtCenter(spec, roomPos = null) {
    if (spec.layer === 'opening') {
      const wall = spec.wall || 's';
      const isH = wall === 'n' || wall === 's';
      const maxLen = isH ? state.room.w : state.room.d;
      const w = Math.min(spec.w, maxLen - 8);
      const op = {
        id: uid('op'),
        type: spec.type,
        name: spec.name,
        wall,
        offset: Math.max(0, Math.round((maxLen - w) / 2)),
        w,
        swing: spec.swing || 'in-left',
      };
      if (roomPos) {
        snapOpeningToPoint(op, roomPos.x, roomPos.y);
      }
      state.openings.push(op);
      state.selectedId = op.id;
      state.selectedKind = 'opening';
      pushHistory();
      renderAll();
      return;
    }

    const cx = roomPos ? roomPos.x : state.room.w / 2;
    const cy = roomPos ? roomPos.y : state.room.d / 2;
    const item = makeItem(spec, cx - spec.w / 2, cy - spec.d / 2, 0);
    const snapped = computeSnappedCenter(item, cx, cy);
    item.cx = snapped.cx;
    item.cy = snapped.cy;
    state.items.push(item);
    state.selectedId = item.id;
    state.selectedKind = 'item';
    pushHistory();
    renderAll();
  }

  function snapOpeningToPoint(op, rx, ry) {
    const { w, d } = state.room;
    const dists = [
      { wall: 'n', dist: Math.abs(ry) },
      { wall: 's', dist: Math.abs(d - ry) },
      { wall: 'w', dist: Math.abs(rx) },
      { wall: 'e', dist: Math.abs(w - rx) },
    ];
    dists.sort((a, b) => a.dist - b.dist);
    op.wall = dists[0].wall;
    const isH = op.wall === 'n' || op.wall === 's';
    const maxLen = isH ? w : d;
    op.w = clamp(op.w, 16, maxLen);
    const pos = isH ? rx - op.w / 2 : ry - op.w / 2;
    op.offset = clamp(snapValue(pos), 0, maxLen - op.w);
  }

  function attachCatalogDrag(card, spec) {
    // Smooth native vertical scroll on touch: tap-to-add instead of blocking scroll
    card.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') {
        const sx = e.clientX;
        const sy = e.clientY;
        const onTouchUp = (ev) => {
          card.removeEventListener('pointerup', onTouchUp);
          card.removeEventListener('pointercancel', onCancel);
          if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 10) {
            addFromCatalogAtCenter(spec);
            if (window.innerWidth <= 780) setMobilePanel('canvas');
          }
        };
        const onCancel = () => {
          card.removeEventListener('pointerup', onTouchUp);
          card.removeEventListener('pointercancel', onCancel);
        };
        card.addEventListener('pointerup', onTouchUp);
        card.addEventListener('pointercancel', onCancel);
        return;
      }
      if (e.button !== 0) return;
      e.preventDefault();
      const startX = e.clientX;
      const startY = e.clientY;
      let moved = false;
      let ghost = null;

      const onMove = (ev) => {
        if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 6) {
          moved = true;
          ghost = document.createElement('div');
          ghost.className = 'drag-ghost';
          ghost.textContent = spec.name;
          document.body.appendChild(ghost);
        }
        if (ghost) {
          ghost.style.left = `${ev.clientX}px`;
          ghost.style.top = `${ev.clientY}px`;
        }
      };

      const onUp = (ev) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        if (ghost) ghost.remove();
        if (!moved) {
          addFromCatalogAtCenter(spec);
          if (window.innerWidth <= 780) setMobilePanel('canvas');
          return;
        }
        const rect = svg.getBoundingClientRect();
        const overCanvas = ev.clientX >= rect.left && ev.clientX <= rect.right && ev.clientY >= rect.top && ev.clientY <= rect.bottom;
        if (overCanvas) {
          const rp = screenToRoom(ev.clientX, ev.clientY);
          addFromCatalogAtCenter(spec, rp);
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }

  // ---- Right Inspector Panel ----
  function renderInspector(metrics) {
    const sel = getSelected();
    const parts = [];

    if (state.selectedKind === 'multi') {
      const group = getSelectedItems();
      const gb = getGroupBounds(group);
      parts.push(`
        <section class="insp-section">
          <div class="insp-item-header">
            <h2 class="insp-item-name">${group.length} Items Selected</h2>
            <span class="insp-badge is-fixture">Group</span>
          </div>
          <p class="field-help">Combined size: <b>${formatDim(gb.w)} × ${formatDim(gb.d)}</b>. Drag any selected item or use arrow keys to move together.</p>
          <div class="multi-chip-list">
            ${group.slice(0, 12).map((it) => `<span class="multi-chip">${escapeHtml(it.name)}</span>`).join('')}
            ${group.length > 12 ? `<span class="multi-chip">+${group.length - 12} more</span>` : ''}
          </div>
          <div class="action-row">
            <button type="button" class="btn btn-subtle btn-xs" id="insp-rot-l" title="Rotate group 90° left">↺ 90°</button>
            <button type="button" class="btn btn-subtle btn-xs" id="insp-rot-r" title="Rotate group 90° right (R)">↻ 90°</button>
            <button type="button" class="btn btn-subtle btn-xs" id="insp-dup" title="Duplicate group (Cmd/Ctrl+D)">Duplicate</button>
          </div>
          <div class="action-row-2">
            <button type="button" class="btn btn-subtle btn-xs" id="insp-clear-sel">Clear Selection</button>
            <button type="button" class="btn btn-danger btn-xs" id="insp-del">Delete All</button>
          </div>
        </section>
      `);
    } else if (sel && state.selectedKind === 'item') {
      const b = itemBox(sel);
      const badgeClass = sel.layer === 'wall' ? ' is-wall' : (sel.layer === 'fixture' || sel.layer === 'counter') ? ' is-fixture' : '';
      const layerLabel = sel.layer === 'wall' ? 'Upper' : sel.layer === 'fixture' ? 'Fixture' : sel.layer === 'counter' ? 'Counter' : 'Base';
      parts.push(`
        <section class="insp-section">
          <div class="insp-item-header">
            <h2 class="insp-item-name">${escapeHtml(sel.name)}</h2>
            <span class="insp-badge${badgeClass}">${layerLabel}</span>
          </div>
          <label class="field">
            <span>Label</span>
            <input type="text" id="insp-name" value="${escapeHtml(sel.name)}">
          </label>
          <div class="form-grid-2">
            <label class="field">
              <span>Width (in)</span>
              <input type="number" step="0.5" min="6" max="240" id="insp-w" value="${round2(sel.w)}">
            </label>
            <label class="field">
              <span>Depth (in)</span>
              <input type="number" step="0.5" min="6" max="144" id="insp-d" value="${round2(sel.d)}">
            </label>
          </div>
          <div class="form-grid-2">
            <label class="field">
              <span>From Left (in)</span>
              <input type="number" step="0.5" id="insp-x" value="${round2(b.x)}">
            </label>
            <label class="field">
              <span>From Top (in)</span>
              <input type="number" step="0.5" id="insp-y" value="${round2(b.y)}">
            </label>
          </div>
          ${sel.type === 'island' ? `
          <div class="form-grid-2">
            <label class="field">
              <span>Bar Stools</span>
              <input type="number" step="1" min="0" max="8" id="insp-stools" value="${sel.stools || 0}">
            </label>
            <label class="field">
              <span>Overhang (in)</span>
              <input type="number" step="1" min="0" max="24" id="insp-overhang" value="${sel.overhang || 0}">
            </label>
          </div>` : ''}
          ${sel.type === 'dining-table' ? (() => {
            const lim = diningChairLimits(sel.w, sel.d);
            const sc = clamp(sel.sideChairs ?? 0, 0, lim.maxPerSide);
            const ec = clamp(sel.endChairs ?? 0, 0, lim.maxEnds);
            return `
          <div class="form-grid-2">
            <label class="field">
              <span>Chairs / Side (max ${lim.maxPerSide})</span>
              <input type="number" step="1" min="0" max="${lim.maxPerSide}" id="insp-side-chairs" value="${sc}">
            </label>
            <label class="field">
              <span>End Chairs (max ${lim.maxEnds})</span>
              <input type="number" step="1" min="0" max="${lim.maxEnds}" id="insp-end-chairs" value="${ec}"${lim.maxEnds === 0 ? ' disabled' : ''}>
            </label>
          </div>
          <p class="field-help">${sc * 2 + ec} total chairs · 24"/chair rule${lim.maxEnds === 0 ? ' · End chairs need 30"+ depth' : ''}.</p>`;
          })() : ''}
          ${sel.hasFinish ? `
          <div class="field">
            <span>Finish Color</span>
            <div class="swatch-row">
              ${window.FINISH_SWATCHES.map((sw) => `
                <button type="button" class="swatch${sel.fill === sw.color ? ' is-active' : ''}" data-fill="${sw.color}" style="background:${sw.color}" title="${sw.name}" aria-label="${sw.name}"></button>
              `).join('')}
            </div>
          </div>` : ''}
          <div class="field-inline">
            <span>Facing</span>
            <span class="mono" style="font-family:var(--font-mono);color:var(--ink-muted)">${{ 0: 'South (↓)', 90: 'West (←)', 180: 'North (↑)', 270: 'East (→)' }[sel.rot] || `${sel.rot}°`}</span>
          </div>
          <div class="action-row">
            <button type="button" class="btn btn-subtle btn-xs" id="insp-rot-l" title="Rotate 90° left">↺ 90°</button>
            <button type="button" class="btn btn-subtle btn-xs" id="insp-rot-r" title="Rotate 90° right (R)">↻ 90°</button>
            <button type="button" class="btn btn-subtle btn-xs" id="insp-dup" title="Duplicate (Cmd/Ctrl+D)">Duplicate</button>
          </div>
          <div class="action-row-2">
            <button type="button" class="btn btn-subtle btn-xs" id="insp-snap-wall">Snap to wall</button>
            <button type="button" class="btn btn-danger btn-xs" id="insp-del">Delete</button>
          </div>
        </section>
      `);
    } else if (sel && state.selectedKind === 'opening') {
      parts.push(`
        <section class="insp-section">
          <div class="insp-item-header">
            <h2 class="insp-item-name">${escapeHtml(sel.name)}</h2>
            <span class="insp-badge">Opening</span>
          </div>
          <div class="form-grid-2">
            <label class="field">
              <span>Wall</span>
              <select id="insp-op-wall">
                <option value="n"${sel.wall === 'n' ? ' selected' : ''}>North (Top)</option>
                <option value="e"${sel.wall === 'e' ? ' selected' : ''}>East (Right)</option>
                <option value="s"${sel.wall === 's' ? ' selected' : ''}>South (Bottom)</option>
                <option value="w"${sel.wall === 'w' ? ' selected' : ''}>West (Left)</option>
              </select>
            </label>
            <label class="field">
              <span>Width (in)</span>
              <input type="number" step="1" min="16" max="180" id="insp-op-w" value="${round2(sel.w)}">
            </label>
          </div>
          <label class="field">
            <span>Offset from corner (in)</span>
            <input type="number" step="1" min="0" id="insp-op-off" value="${round2(sel.offset)}">
          </label>
          ${sel.type === 'opening-door' ? `
          <label class="field">
            <span>Hinge Side</span>
            <select id="insp-op-swing">
              <option value="in-left"${sel.swing === 'in-left' ? ' selected' : ''}>Hinge Left</option>
              <option value="in-right"${sel.swing === 'in-right' ? ' selected' : ''}>Hinge Right</option>
            </select>
          </label>` : ''}
          <button type="button" class="btn btn-danger btn-xs" id="insp-del">Delete Opening</button>
        </section>
      `);
    } else {
      parts.push(`
        <section class="insp-section">
          <h2 class="insp-title">Inspector</h2>
          <div class="empty-selection">
            Click any cabinet, appliance, island, or door/window to resize, rotate, change finish, or nudge it precisely.
          </div>
        </section>
      `);
    }

    // Room Metrics & Code Checks
    const isBath = state.roomType === 'bathroom';
    const areaSqFt = Math.round(((state.room.w * state.room.d) - (getNotchRect(state.room) ? getNotchRect(state.room).w * getNotchRect(state.room).d : 0)) / 144);
    const baseRunInches = state.items.filter((i) => i.layer === 'base' && i.type !== 'island' && i.type !== 'dining-table').reduce((acc, i) => acc + i.w, 0);
    const baseCount = state.items.filter((i) => isBath
      ? ['vanity-single', 'vanity-double', 'toilet', 'toilet-wall', 'bidet', 'shower-walkin', 'tub-alcove', 'tub-freestanding', 'linen-tower'].includes(i.type)
      : ['base-cabinet', 'drawer-base', 'corner-base', 'sink-base', 'tall-pantry', 'trash-pullout'].includes(i.type)).length;
    const { issues, tri } = metrics;

    const checks = [];
    if (!isBath) {
      if (tri) {
        checks.push({
          cls: tri.ok ? 'is-ok' : 'is-warn',
          text: tri.ok
            ? `Work triangle is ${formatDim(tri.total)} (balanced 12'–26').`
            : `Work triangle is ${formatDim(tri.total)}. Ideal total is 12'–26', each leg 4'–9'.`,
        });
      } else {
        checks.push({ cls: '', text: 'Add a sink, range, and fridge to measure the work triangle.' });
      }
      if (issues.minIslandGap !== null) {
        const ok = issues.minIslandGap >= 36;
        checks.push({
          cls: ok ? 'is-ok' : 'is-warn',
          text: ok
            ? `Island walkway clearance: ${formatDim(issues.minIslandGap)} (good, 36"+).`
            : `Island walkway is tight (${formatDim(issues.minIslandGap)}). Aim for 36"–48".`,
        });
      }
    } else if (issues.ruleWarnings.length === 0 && issues.collidingIds.size === 0) {
      checks.push({ cls: 'is-ok', text: 'Toilet & fixture clearances look good.' });
    }
    if (issues.collidingIds.size > 0) {
      checks.push({ cls: 'is-error', text: `${issues.collidingIds.size} item(s) overlap.` });
    }
    if (issues.ruleWarnings) {
      for (const w of issues.ruleWarnings.slice(0, 4)) {
        checks.push({ cls: 'is-warn', text: w });
      }
    }

    parts.push(`
      <section class="insp-section">
        <h2 class="insp-title">Plan Summary</h2>
        <div class="stat-grid">
          <div class="stat-card">
            <div class="stat-label">Floor Area</div>
            <div class="stat-value">${areaSqFt} sq ft</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">${isBath ? 'Fixtures' : 'Cabinets'}</div>
            <div class="stat-value">${baseCount} ${isBath ? 'pcs' : 'base'}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">${isBath ? 'Room Type' : 'Wall Run'}</div>
            <div class="stat-value">${isBath ? 'Bathroom' : formatDim(baseRunInches)}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Openings</div>
            <div class="stat-value">${state.openings.length}</div>
          </div>
        </div>
        <ul class="check-list">
          ${checks.map((c) => `<li class="check-item ${c.cls}">${escapeHtml(c.text)}</li>`).join('')}
        </ul>
      </section>
    `);

    parts.push(`
      <section class="insp-section shortcut-section">
        <h2 class="insp-title">Shortcuts</h2>
        <dl class="shortcut-list">
          <dt><kbd>R</kbd></dt><dd>Rotate selected 90°</dd>
          <dt><kbd>M</kbd></dt><dd>Toggle ruler tool</dd>
          <dt><kbd>S</kbd></dt><dd>Toggle multi-select tool</dd>
          <dt><kbd>Arrows</kbd></dt><dd>Nudge 1" (Shift = 6")</dd>
          <dt><kbd>⌘/Ctrl D</kbd></dt><dd>Duplicate selected</dd>
          <dt><kbd>Del</kbd></dt><dd>Delete selected</dd>
          <dt><kbd>Space</kbd></dt><dd>Hold &amp; drag to pan</dd>
        </dl>
      </section>
    `);

    inspectorContent.innerHTML = parts.join('');
    bindInspectorEvents(sel);
  }

  function bindInspectorEvents(sel) {
    if (state.selectedKind === 'multi') {
      const rL = document.getElementById('insp-rot-l');
      const rR = document.getElementById('insp-rot-r');
      const dup = document.getElementById('insp-dup');
      const del = document.getElementById('insp-del');
      const clr = document.getElementById('insp-clear-sel');
      if (rL) rL.addEventListener('click', () => rotateSelected(-90));
      if (rR) rR.addEventListener('click', () => rotateSelected(90));
      if (dup) dup.addEventListener('click', duplicateSelected);
      if (del) del.addEventListener('click', deleteSelected);
      if (clr) clr.addEventListener('click', () => { clearSelection(); renderAll(); });
      return;
    }
    if (!sel) return;
    const delBtn = document.getElementById('insp-del');
    if (delBtn) delBtn.addEventListener('click', deleteSelected);

    if (state.selectedKind === 'opening') {
      const wEl = document.getElementById('insp-op-w');
      const wallEl = document.getElementById('insp-op-wall');
      const offEl = document.getElementById('insp-op-off');
      const swingEl = document.getElementById('insp-op-swing');
      if (wallEl) wallEl.addEventListener('change', () => {
        sel.wall = wallEl.value;
        const maxLen = sel.wall === 'n' || sel.wall === 's' ? state.room.w : state.room.d;
        sel.w = clamp(sel.w, 16, maxLen);
        sel.offset = clamp(sel.offset, 0, maxLen - sel.w);
        pushHistory(); renderAll();
      });
      if (wEl) wEl.addEventListener('change', () => {
        const maxLen = sel.wall === 'n' || sel.wall === 's' ? state.room.w : state.room.d;
        sel.w = clamp(parseFloat(wEl.value) || sel.w, 16, maxLen);
        sel.offset = clamp(sel.offset, 0, maxLen - sel.w);
        pushHistory(); renderAll();
      });
      if (offEl) offEl.addEventListener('change', () => {
        const maxLen = sel.wall === 'n' || sel.wall === 's' ? state.room.w : state.room.d;
        sel.offset = clamp(parseFloat(offEl.value) || 0, 0, maxLen - sel.w);
        pushHistory(); renderAll();
      });
      if (swingEl) swingEl.addEventListener('change', () => {
        sel.swing = swingEl.value;
        pushHistory(); renderAll();
      });
      return;
    }

    const nameEl = document.getElementById('insp-name');
    const wEl = document.getElementById('insp-w');
    const dEl = document.getElementById('insp-d');
    const xEl = document.getElementById('insp-x');
    const yEl = document.getElementById('insp-y');
    const stoolsEl = document.getElementById('insp-stools');
    const overhangEl = document.getElementById('insp-overhang');
    const sideChairsEl = document.getElementById('insp-side-chairs');
    const endChairsEl = document.getElementById('insp-end-chairs');
    const rotL = document.getElementById('insp-rot-l');
    const rotR = document.getElementById('insp-rot-r');
    const dupBtn = document.getElementById('insp-dup');
    const snapBtn = document.getElementById('insp-snap-wall');

    if (nameEl) nameEl.addEventListener('change', () => { sel.name = nameEl.value.trim() || sel.name; pushHistory(); renderAll(); });
    if (wEl) wEl.addEventListener('change', () => { sel.w = clamp(parseFloat(wEl.value) || sel.w, 6, 240); clampDiningChairs(sel); pushHistory(); renderAll(); });
    if (dEl) dEl.addEventListener('change', () => { sel.d = clamp(parseFloat(dEl.value) || sel.d, 6, 144); clampDiningChairs(sel); pushHistory(); renderAll(); });
    if (xEl) xEl.addEventListener('change', () => {
      const b = itemBox(sel);
      sel.cx = (parseFloat(xEl.value) || 0) + b.w / 2;
      pushHistory(); renderAll();
    });
    if (yEl) yEl.addEventListener('change', () => {
      const b = itemBox(sel);
      sel.cy = (parseFloat(yEl.value) || 0) + b.d / 2;
      pushHistory(); renderAll();
    });
    if (stoolsEl) stoolsEl.addEventListener('change', () => { sel.stools = clamp(parseInt(stoolsEl.value, 10) || 0, 0, 8); pushHistory(); renderAll(); });
    if (overhangEl) overhangEl.addEventListener('change', () => { sel.overhang = clamp(parseFloat(overhangEl.value) || 0, 0, 24); pushHistory(); renderAll(); });
    if (sideChairsEl) sideChairsEl.addEventListener('change', () => {
      sel.sideChairs = parseInt(sideChairsEl.value, 10) || 0;
      clampDiningChairs(sel);
      pushHistory(); renderAll();
    });
    if (endChairsEl) endChairsEl.addEventListener('change', () => {
      sel.endChairs = parseInt(endChairsEl.value, 10) || 0;
      clampDiningChairs(sel);
      pushHistory(); renderAll();
    });
    if (rotL) rotL.addEventListener('click', () => rotateSelected(-90));
    if (rotR) rotR.addEventListener('click', () => rotateSelected(90));
    if (dupBtn) dupBtn.addEventListener('click', duplicateSelected);
    if (snapBtn) snapBtn.addEventListener('click', snapSelectedToNearestWall);

    inspectorContent.querySelectorAll('.swatch').forEach((btn) => {
      btn.addEventListener('click', () => {
        sel.fill = btn.dataset.fill;
        pushHistory();
        renderAll();
      });
    });
  }

  // ---- Selection Actions (Single & Multi-Item Group) ----
  function rotateSelected(delta = 90) {
    if (state.selectedKind === 'multi') {
      const group = getSelectedItems();
      if (!group.length) return;
      const gb = getGroupBounds(group);
      const rad = (delta * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      for (const it of group) {
        const dx = it.cx - gb.cx;
        const dy = it.cy - gb.cy;
        it.cx = gb.cx + dx * cos - dy * sin;
        it.cy = gb.cy + dx * sin + dy * cos;
        it.rot = ((it.rot + delta) % 360 + 360) % 360;
      }
      pushHistory();
      renderAll();
      return;
    }
    const sel = getSelected();
    if (!sel || state.selectedKind !== 'item') return;
    sel.rot = ((sel.rot + delta) % 360 + 360) % 360;
    const snapped = computeSnappedCenter(sel, sel.cx, sel.cy);
    sel.cx = snapped.cx;
    sel.cy = snapped.cy;
    pushHistory();
    renderAll();
  }

  function deleteSelected() {
    if (state.selectedKind === 'multi') {
      const idSet = new Set(state.selectedIds);
      state.items = state.items.filter((i) => !idSet.has(i.id));
      clearSelection();
      pushHistory();
      renderAll();
      return;
    }
    if (!state.selectedId) return;
    if (state.selectedKind === 'opening') {
      state.openings = state.openings.filter((o) => o.id !== state.selectedId);
    } else {
      state.items = state.items.filter((i) => i.id !== state.selectedId);
    }
    clearSelection();
    pushHistory();
    renderAll();
  }

  function duplicateSelected() {
    if (state.selectedKind === 'multi') {
      const group = getSelectedItems();
      if (!group.length) return;
      const newIds = [];
      for (const it of group) {
        const copy = { ...it, id: uid('it'), cx: it.cx + 12, cy: it.cy + 12 };
        state.items.push(copy);
        newIds.push(copy.id);
      }
      setMultiSelection(newIds);
      pushHistory();
      renderAll();
      return;
    }
    const sel = getSelected();
    if (!sel || state.selectedKind !== 'item') return;
    const copy = { ...sel, id: uid('it'), cx: sel.cx + 12, cy: sel.cy + 12 };
    state.items.push(copy);
    setSingleSelection('item', copy.id);
    pushHistory();
    renderAll();
  }

  function snapSelectedToNearestWall() {
    const sel = getSelected();
    if (!sel || state.selectedKind !== 'item') return;
    const b = itemBox(sel);
    const distances = [
      { wall: 'n', dist: b.y },
      { wall: 's', dist: state.room.d - b.y2 },
      { wall: 'w', dist: b.x },
      { wall: 'e', dist: state.room.w - b.x2 },
    ].sort((a, c) => a.dist - c.dist);
    const wall = distances[0].wall;
    if (wall === 'n') { sel.rot = 0; sel.cy = sel.d / 2; }
    if (wall === 's') { sel.rot = 180; sel.cy = state.room.d - sel.d / 2; }
    if (wall === 'w') { sel.rot = 270; sel.cx = sel.d / 2; }
    if (wall === 'e') { sel.rot = 90; sel.cx = state.room.w - sel.d / 2; }
    pushHistory();
    renderAll();
  }

  // ---- Canvas Pointer Interactions (Mouse + Multi-Touch Pinch/Pan) ----
  function getPinchMetrics() {
    const pts = Array.from(activePointers.values());
    const dx = pts[1].x - pts[0].x;
    const dy = pts[1].y - pts[0].y;
    return {
      dist: Math.hypot(dx, dy) || 1,
      midX: (pts[0].x + pts[1].x) / 2,
      midY: (pts[0].y + pts[1].y) / 2,
    };
  }

  svg.addEventListener('pointerdown', (e) => {
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Enter 2-finger pinch-zoom + pan mode cleanly
    if (activePointers.size === 2) {
      if (dragState && dragState.changed) {
        pushHistory();
      }
      dragState = null;
      ruler.dragging = null;
      ruler.downPos = null;
      selector.marquee = null;
      activeGuides = [];
      renderGuides();
      svg.classList.remove('is-panning');
      const m = getPinchMetrics();
      pinchState = {
        startDist: m.dist,
        startMidX: m.midX,
        startMidY: m.midY,
        startScale: state.view.scale,
        startVX: state.view.x,
        startVY: state.view.y,
      };
      try { svg.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      return;
    }

    const target = e.target;

    // Ruler tool intercepts primary clicks/taps before selection/dragging
    if (ruler.active && !spaceHeld && e.button === 0) {
      e.preventDefault();
      e.stopPropagation();
      const rp = screenToRoom(e.clientX, e.clientY);
      const endHit = target.getAttribute && target.getAttribute('data-ruler-end');
      if (ruler.pinned && (endHit === 'a' || endHit === 'b')) {
        ruler.dragging = endHit;
        ruler.downPos = { x: e.clientX, y: e.clientY };
        try { svg.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
        return;
      }
      if (!ruler.a || ruler.pinned) {
        ruler.a = snapRulerPoint(rp.x, rp.y);
        ruler.b = { ...ruler.a };
        ruler.pinned = false;
        ruler.dragging = 'new';
        ruler.downPos = { x: e.clientX, y: e.clientY };
      } else {
        // Click-click placement: second click pins Point B
        ruler.b = snapRulerPoint(rp.x, rp.y, ruler.a, e.shiftKey);
        ruler.pinned = true;
        ruler.dragging = null;
        ruler.downPos = null;
      }
      renderCanvas();
      try { svg.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      return;
    }
    const resizeMode = target.getAttribute && target.getAttribute('data-resize');
    const itemNode = target.closest && target.closest('.kitchen-item');
    const opNode = target.closest && target.closest('.wall-opening');

    // Pan with Space + click or middle button
    if (spaceHeld || e.button === 1) {
      e.preventDefault();
      svg.classList.add('is-panning');
      dragState = {
        kind: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        origVX: state.view.x,
        origVY: state.view.y,
      };
      svg.setPointerCapture(e.pointerId);
      return;
    }

    if (e.button !== 0) return;

    // Resize handle
    if (resizeMode) {
      e.stopPropagation();
      const item = state.items.find((i) => i.id === target.getAttribute('data-id'));
      if (!item) return;
      const rp = screenToRoom(e.clientX, e.clientY);
      dragState = {
        kind: 'resize',
        item,
        mode: resizeMode,
        startRoom: rp,
        origW: item.w,
        origD: item.d,
        origCx: item.cx,
        origCy: item.cy,
      };
      svg.setPointerCapture(e.pointerId);
      return;
    }

    // Wall opening drag
    if (opNode) {
      const id = opNode.getAttribute('data-id');
      const op = state.openings.find((o) => o.id === id);
      if (!op) return;
      state.selectedId = id;
      state.selectedKind = 'opening';
      dragState = { kind: 'opening', op, changed: false };
      renderAll();
      svg.setPointerCapture(e.pointerId);
      return;
    }

    // Item click / drag (supports Shift+Click toggle & multi-item group move!)
    if (itemNode) {
      const id = itemNode.getAttribute('data-id');
      const item = state.items.find((i) => i.id === id);
      if (!item) return;

      if (e.shiftKey) {
        const curIds = getSelectedItems().map((i) => i.id);
        const nextIds = curIds.includes(id) ? curIds.filter((x) => x !== id) : [...curIds, id];
        setMultiSelection(nextIds);
        renderAll();
        return;
      }

      if (state.selectedKind === 'multi' && state.selectedIds.includes(id)) {
        const group = getSelectedItems();
        const rp = screenToRoom(e.clientX, e.clientY);
        dragState = {
          kind: 'group',
          items: group,
          startRoomX: rp.x,
          startRoomY: rp.y,
          origins: group.map((it) => ({ item: it, cx: it.cx, cy: it.cy })),
          origBounds: getGroupBounds(group),
          changed: false,
        };
        renderAll();
        svg.setPointerCapture(e.pointerId);
        return;
      }

      setSingleSelection('item', id);
      const rp = screenToRoom(e.clientX, e.clientY);
      dragState = {
        kind: 'item',
        item,
        offsetX: item.cx - rp.x,
        offsetY: item.cy - rp.y,
        changed: false,
      };
      renderAll();
      svg.setPointerCapture(e.pointerId);
      return;
    }

    // Empty canvas drag: draw marquee selection box when Select tool is active (or Shift held), otherwise pan
    if (selector.active || e.shiftKey) {
      const rp = screenToRoom(e.clientX, e.clientY);
      const baseIds = e.shiftKey ? getSelectedItems().map((i) => i.id) : [];
      if (!e.shiftKey) clearSelection();
      selector.marquee = { x1: rp.x, y1: rp.y, x2: rp.x, y2: rp.y };
      dragState = { kind: 'marquee', baseIds, changed: false };
      renderAll();
      svg.setPointerCapture(e.pointerId);
      return;
    }

    // Empty canvas click: deselect and allow panning
    clearSelection();
    renderAll();
    dragState = {
      kind: 'pan',
      startX: e.clientX,
      startY: e.clientY,
      origVX: state.view.x,
      origVY: state.view.y,
    };
    svg.classList.add('is-panning');
    svg.setPointerCapture(e.pointerId);
  });

  svg.addEventListener('pointermove', (e) => {
    if (activePointers.has(e.pointerId)) {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (pinchState && activePointers.size >= 2) {
      const m = getPinchMetrics();
      const rect = svg.getBoundingClientRect();
      const factor = m.dist / pinchState.startDist;
      const nextScale = clamp(pinchState.startScale * factor, 0.6, 16);
      const startLocalX = pinchState.startMidX - rect.left;
      const startLocalY = pinchState.startMidY - rect.top;
      const rx = (startLocalX - pinchState.startVX) / pinchState.startScale;
      const ry = (startLocalY - pinchState.startVY) / pinchState.startScale;
      const curLocalX = m.midX - rect.left;
      const curLocalY = m.midY - rect.top;
      state.view.scale = nextScale;
      state.view.x = curLocalX - rx * nextScale;
      state.view.y = curLocalY - ry * nextScale;
      applyViewTransform();
      return;
    }

    const rp = screenToRoom(e.clientX, e.clientY);
    cursorCoords.textContent = `X: ${formatDim(rp.x)}   Y: ${formatDim(rp.y)}`;

    // Live ruler preview / endpoint dragging
    if (ruler.active && ruler.a && !ruler.pinned) {
      ruler.b = snapRulerPoint(rp.x, rp.y, ruler.a, e.shiftKey);
      renderCanvas();
      return;
    }
    if (ruler.active && (ruler.dragging === 'a' || ruler.dragging === 'b')) {
      const anchor = ruler.dragging === 'a' ? ruler.b : ruler.a;
      ruler[ruler.dragging] = snapRulerPoint(rp.x, rp.y, anchor, e.shiftKey);
      renderCanvas();
      return;
    }

    if (!dragState) return;
    if (dragState.kind === 'pan') {
      state.view.x = dragState.origVX + (e.clientX - dragState.startX);
      state.view.y = dragState.origVY + (e.clientY - dragState.startY);
      applyViewTransform();
      return;
    }

    if (dragState.kind === 'marquee' && selector.marquee) {
      selector.marquee.x2 = rp.x;
      selector.marquee.y2 = rp.y;
      const mb = {
        x: Math.min(selector.marquee.x1, selector.marquee.x2),
        y: Math.min(selector.marquee.y1, selector.marquee.y2),
        x2: Math.max(selector.marquee.x1, selector.marquee.x2),
        y2: Math.max(selector.marquee.y1, selector.marquee.y2),
      };
      const hits = state.items
        .filter((it) => !(it.layer === 'wall' && !state.overlays.wallCabs))
        .filter((it) => rectsOverlap(mb, itemBox(it), 0))
        .map((it) => it.id);
      setMultiSelection([...dragState.baseIds, ...hits]);
      renderCanvas();
      return;
    }

    if (dragState.kind === 'group') {
      const rawDx = snapValue(rp.x - dragState.startRoomX);
      const rawDy = snapValue(rp.y - dragState.startRoomY);
      const gb = dragState.origBounds;
      let dx = rawDx;
      let dy = rawDy;
      const guides = [];
      const groupSet = new Set(dragState.items.map((i) => i.id));
      const txList = [0, state.room.w];
      const tyList = [0, state.room.d];
      for (const other of state.items) {
        if (groupSet.has(other.id)) continue;
        const b = itemBox(other);
        txList.push(b.x, b.x2);
        tyList.push(b.y, b.y2);
      }
      let bestDx = SNAP_MAGNET_THRESHOLD;
      let snapX = null;
      for (const tx of txList) {
        const dL = Math.abs(gb.x + dx - tx);
        if (dL < bestDx) { bestDx = dL; dx = tx - gb.x; snapX = tx; }
        const dR = Math.abs(gb.x2 + dx - tx);
        if (dR < bestDx) { bestDx = dR; dx = tx - gb.x2; snapX = tx; }
      }
      if (snapX !== null) guides.push({ axis: 'x', pos: snapX });
      let bestDy = SNAP_MAGNET_THRESHOLD;
      let snapY = null;
      for (const ty of tyList) {
        const dT = Math.abs(gb.y + dy - ty);
        if (dT < bestDy) { bestDy = dT; dy = ty - gb.y; snapY = ty; }
        const dB = Math.abs(gb.y2 + dy - ty);
        if (dB < bestDy) { bestDy = dB; dy = ty - gb.y2; snapY = ty; }
      }
      if (snapY !== null) guides.push({ axis: 'y', pos: snapY });

      if (dx !== 0 || dy !== 0) dragState.changed = true;
      for (const o of dragState.origins) {
        o.item.cx = o.cx + dx;
        o.item.cy = o.cy + dy;
      }
      activeGuides = guides;
      renderCanvas();
      return;
    }

    if (dragState.kind === 'item') {
      const { item, offsetX, offsetY } = dragState;
      const desiredCx = rp.x + offsetX;
      const desiredCy = rp.y + offsetY;
      const snapped = computeSnappedCenter(item, desiredCx, desiredCy);
      if (snapped.cx !== item.cx || snapped.cy !== item.cy) dragState.changed = true;
      item.cx = snapped.cx;
      item.cy = snapped.cy;
      activeGuides = snapped.guides;
      renderCanvas();
      return;
    }

    if (dragState.kind === 'opening') {
      snapOpeningToPoint(dragState.op, rp.x, rp.y);
      dragState.changed = true;
      renderCanvas();
      return;
    }

    if (dragState.kind === 'resize') {
      const { item, mode, startRoom, origW, origD, origCx, origCy } = dragState;
      // Rotate delta into item's local frame
      const rad = (-item.rot * Math.PI) / 180;
      const gdx = rp.x - startRoom.x;
      const gdy = rp.y - startRoom.y;
      const ldx = gdx * Math.cos(rad) - gdy * Math.sin(rad);
      const ldy = gdx * Math.sin(rad) + gdy * Math.cos(rad);
      const step = state.snap > 0 ? state.snap : 0.5;
      const snapR = (v) => Math.round(v / step) * step;

      let nw = origW;
      let nd = origD;
      let shiftX = 0;
      let shiftY = 0;

      if (mode.includes('e')) {
        nw = clamp(snapR(origW + ldx), 9, 240);
        shiftX = (nw - origW) / 2;
      }
      if (mode.includes('w')) {
        nw = clamp(snapR(origW - ldx), 9, 240);
        shiftX = -(nw - origW) / 2;
      }
      if (mode.includes('s')) {
        nd = clamp(snapR(origD + ldy), 9, 120);
        shiftY = (nd - origD) / 2;
      }
      if (mode.includes('n')) {
        nd = clamp(snapR(origD - ldy), 9, 120);
        shiftY = -(nd - origD) / 2;
      }

      const fwd = (item.rot * Math.PI) / 180;
      item.w = nw;
      item.d = nd;
      clampDiningChairs(item);
      item.cx = origCx + shiftX * Math.cos(fwd) - shiftY * Math.sin(fwd);
      item.cy = origCy + shiftX * Math.sin(fwd) + shiftY * Math.cos(fwd);
      dragState.changed = true;
      renderCanvas();
    }
  });

  const endSvgPointer = (e) => {
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) pinchState = null;
    if (ruler.active && ruler.dragging) {
      const movedPx = ruler.downPos ? Math.hypot(e.clientX - ruler.downPos.x, e.clientY - ruler.downPos.y) : 0;
      if (ruler.dragging === 'new') {
        if (movedPx >= 6) {
          // Completed click-and-drag measurement
          ruler.pinned = true;
        } else {
          // Simple click at Point A: keep live rubber-band waiting for Point B click
          ruler.b = null;
        }
      }
      ruler.dragging = null;
      ruler.downPos = null;
      renderCanvas();
      try { svg.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      return;
    }
    if (dragState && dragState.kind === 'marquee') {
      selector.marquee = null;
      dragState = null;
      renderAll();
      try { svg.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      return;
    }
    if (!dragState) return;
    svg.classList.remove('is-panning');
    if (dragState.changed) {
      pushHistory();
      renderAll();
    }
    activeGuides = [];
    renderGuides();
    dragState = null;
    try { svg.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
  };
  svg.addEventListener('pointerup', endSvgPointer);
  svg.addEventListener('pointercancel', endSvgPointer);

  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.91;
    zoomAt(factor, e.clientX, e.clientY);
  }, { passive: false });

  // ---- Keyboard Shortcuts ----
  window.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) || '';
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

    if (e.code === 'Space' && !typing) {
      spaceHeld = true;
      svg.classList.add('space-pan');
      return;
    }

    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !typing) {
      e.preventDefault();
      if (e.shiftKey) redo(); else undo();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd' && !typing) {
      e.preventDefault();
      duplicateSelected();
      return;
    }
    if (typing) return;

    if (e.key === 'm' || e.key === 'M') {
      if (state.mode === '2d') setRulerActive(!ruler.active);
    } else if (e.key === 's' || e.key === 'S') {
      if (state.mode === '2d') setSelectToolActive(!selector.active);
    } else if (e.key === 'r' || e.key === 'R') {
      rotateSelected(e.shiftKey ? -90 : 90);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      deleteSelected();
    } else if (e.key === 'Escape') {
      if (ruler.active) {
        setRulerActive(false);
      } else if (selector.active) {
        setSelectToolActive(false);
      } else {
        clearSelection();
        renderAll();
      }
    } else if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      const group = getSelectedItems();
      if (!group.length) return;
      e.preventDefault();
      const step = e.shiftKey ? 6 : 1;
      for (const it of group) {
        if (e.key === 'ArrowLeft') it.cx -= step;
        if (e.key === 'ArrowRight') it.cx += step;
        if (e.key === 'ArrowUp') it.cy -= step;
        if (e.key === 'ArrowDown') it.cy += step;
      }
      pushHistory();
      renderAll();
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') {
      spaceHeld = false;
      svg.classList.remove('space-pan');
    }
  });

  // ---- Topbar & Modal Wiring ----
  const unitSelect = document.getElementById('unit-select');
  const snapSelect = document.getElementById('snap-select');

  unitSelect.value = state.unit;
  unitSelect.addEventListener('change', () => {
    state.unit = unitSelect.value;
    persist();
    renderAll();
    renderCatalog();
  });

  snapSelect.value = String(state.snap);
  snapSelect.addEventListener('change', () => {
    state.snap = parseInt(snapSelect.value, 10) || 0;
    persist();
  });

  const bindToggle = (id, key) => {
    const btn = document.getElementById(id);
    const sync = () => {
      btn.classList.toggle('is-active', !!state.overlays[key]);
      btn.setAttribute('aria-pressed', state.overlays[key] ? 'true' : 'false');
    };
    sync();
    btn.addEventListener('click', () => {
      state.overlays[key] = !state.overlays[key];
      sync();
      persist();
      renderAll();
    });
  };
  bindToggle('btn-toggle-dims', 'dims');
  bindToggle('btn-toggle-clearance', 'clearance');
  bindToggle('btn-toggle-triangle', 'triangle');
  bindToggle('btn-toggle-wall-cabs', 'wallCabs');
  if (btnToolSelect) {
    btnToolSelect.addEventListener('click', () => setSelectToolActive(!selector.active));
  }
  if (btnToolRuler) {
    btnToolRuler.addEventListener('click', () => setRulerActive(!ruler.active));
  }

  btnUndo.addEventListener('click', undo);
  btnRedo.addEventListener('click', redo);
  document.getElementById('btn-zoom-in').addEventListener('click', () => zoomAt(1.2));
  document.getElementById('btn-zoom-out').addEventListener('click', () => zoomAt(0.83));
  document.getElementById('btn-zoom-fit').addEventListener('click', zoomFit);
  catalogSearch.addEventListener('input', () => {
    state.searchQuery = catalogSearch.value;
    renderCatalog();
  });

  // Room Setup Dialog
  const dialogRoom = document.getElementById('dialog-room');
  const shapeSelect = document.getElementById('input-room-shape');
  const notchFields = document.getElementById('notch-fields');

  shapeSelect.addEventListener('change', () => {
    notchFields.hidden = shapeSelect.value === 'rect';
  });

  document.getElementById('btn-room-setup').addEventListener('click', () => {
    const activeRec = getActiveRoomRecord();
    document.getElementById('input-project-name').value = state.projectName === 'Home Studio' ? '' : (state.projectName || '');
    document.getElementById('input-room-name').value = activeRec ? activeRec.name : '';
    const delBtn = document.getElementById('btn-delete-room');
    if (delBtn) delBtn.disabled = state.rooms.length <= 1;
    document.getElementById('input-room-w').value = formatDim(state.room.w);
    document.getElementById('input-room-d').value = formatDim(state.room.d);
    document.getElementById('input-wall-t').value = `${state.room.wallT}"`;
    shapeSelect.value = state.room.shape || 'rect';
    notchFields.hidden = shapeSelect.value === 'rect';
    document.getElementById('input-notch-w').value = formatDim(state.room.notchW || 48);
    document.getElementById('input-notch-d').value = formatDim(state.room.notchD || 48);
    document.getElementById('input-room-keep').value = 'keep';
    const labels = state.room.labels || {};
    document.getElementById('input-wall-n').value = labels.n || '';
    document.getElementById('input-wall-s').value = labels.s || '';
    document.getElementById('input-wall-w').value = labels.w || '';
    document.getElementById('input-wall-e').value = labels.e || '';
    dialogRoom.showModal();
  });

  document.getElementById('form-room').addEventListener('submit', (e) => {
    if (e.submitter && e.submitter.value !== 'apply') return;
    const pName = document.getElementById('input-project-name').value.trim();
    state.projectName = pName || 'Home Studio';
    const activeRec = getActiveRoomRecord();
    const rName = document.getElementById('input-room-name').value.trim();
    if (activeRec && rName) activeRec.name = rName;
    syncProjectTitle();
    renderRoomTabs();
    const nw = clamp(parseDim(document.getElementById('input-room-w').value, state.room.w), 36, 600);
    const nd = clamp(parseDim(document.getElementById('input-room-d').value, state.room.d), 36, 600);
    state.room = {
      w: nw,
      d: nd,
      wallT: clamp(parseDim(document.getElementById('input-wall-t').value, 5), 2, 16),
      shape: shapeSelect.value,
      notchW: clamp(parseDim(document.getElementById('input-notch-w').value, 48), 12, nw - 24),
      notchD: clamp(parseDim(document.getElementById('input-notch-d').value, 48), 12, nd - 24),
      labels: {
        n: document.getElementById('input-wall-n').value.trim(),
        s: document.getElementById('input-wall-s').value.trim(),
        w: document.getElementById('input-wall-w').value.trim(),
        e: document.getElementById('input-wall-e').value.trim(),
      },
    };
    if (document.getElementById('input-room-keep').value === 'clear') {
      state.items = [];
      state.openings = [];
      state.selectedId = null;
      state.selectedKind = null;
    }
    pushHistory();
    zoomFit();
    renderAll();
  });

  document.getElementById('btn-duplicate-room').addEventListener('click', () => {
    syncActiveRoomToArray();
    const cur = getActiveRoomRecord();
    if (!cur) return;
    const copy = createRoomRecord({
      name: `${cur.name} Copy`,
      roomType: cur.roomType,
      room: JSON.parse(JSON.stringify(cur.room)),
      openings: JSON.parse(JSON.stringify(cur.openings)),
      items: JSON.parse(JSON.stringify(cur.items)).map((it) => ({ ...it, id: uid('it') })),
      theme: { ...cur.theme },
      heights: { ...cur.heights },
    });
    state.rooms.push(copy);
    dialogRoom.close();
    switchRoom(copy.id);
    pushHistory();
  });

  document.getElementById('btn-delete-room').addEventListener('click', async () => {
    if (await deleteRoom(state.activeRoomId)) {
      dialogRoom.close();
    }
  });

  // Add Room Dialog
  const dialogAddRoom = document.getElementById('dialog-add-room');
  const addRoomPresetSelect = document.getElementById('input-add-room-preset');
  const addRoomNameInput = document.getElementById('input-add-room-name');

  function populateAddRoomPresets() {
    const list = getPresetsForType(addRoomType);
    addRoomPresetSelect.innerHTML = list.map((p) => `<option value="${p.id}">${escapeHtml(p.name)} — ${escapeHtml(p.description)}</option>`).join('');
    if (addRoomType === 'bathroom') {
      const count = state.rooms.filter((r) => r.roomType === 'bathroom').length;
      addRoomNameInput.value = count === 0 ? 'Primary Bath' : `Bathroom ${count + 1}`;
    } else {
      const count = state.rooms.filter((r) => r.roomType === 'kitchen').length;
      addRoomNameInput.value = count === 0 ? 'Main Kitchen' : `Kitchen ${count + 1}`;
    }
  }

  document.querySelectorAll('#add-room-type .room-type-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      addRoomType = btn.dataset.roomType;
      document.querySelectorAll('#add-room-type .room-type-card').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      populateAddRoomPresets();
    });
  });

  document.getElementById('btn-add-room').addEventListener('click', () => {
    addRoomType = 'bathroom';
    document.querySelectorAll('#add-room-type .room-type-card').forEach((b) => {
      const active = b.dataset.roomType === addRoomType;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    populateAddRoomPresets();
    dialogAddRoom.showModal();
  });

  document.getElementById('form-add-room').addEventListener('submit', (e) => {
    if (e.submitter && e.submitter.value !== 'add') return;
    syncActiveRoomToArray();
    const name = addRoomNameInput.value.trim() || (addRoomType === 'bathroom' ? 'Bathroom' : 'Kitchen');
    const presetId = addRoomPresetSelect.value;
    const rec = createRoomRecord({ name, roomType: addRoomType, presetId });
    state.rooms.push(rec);
    switchRoom(rec.id);
    pushHistory();
  });

  // Presets Dialog
  const dialogPresets = document.getElementById('dialog-presets');
  const presetGrid = document.getElementById('preset-grid');
  function buildPresetsUi() {
    presetGrid.innerHTML = '';
    for (const p of getPresetsForType()) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'preset-card';
      card.innerHTML = `<strong>${escapeHtml(p.name)}</strong><span>${escapeHtml(p.description)}</span>`;
      card.addEventListener('click', () => {
        const next = makePresetLayout(p.id, state.roomType);
        state.room = next.room;
        state.openings = next.openings;
        state.items = next.items;
        clearSelection();
        pushHistory();
        zoomFit();
        renderAll();
        dialogPresets.close();
      });
      presetGrid.appendChild(card);
    }
  }
  buildPresetsUi();
  document.getElementById('btn-presets').addEventListener('click', () => dialogPresets.showModal());

  // Export / Import Dialog
  const dialogExport = document.getElementById('dialog-export');
  const jsonPreview = document.getElementById('export-json-preview');
  const aiPromptPreview = document.getElementById('export-ai-prompt');

  function getExportPayload() {
    syncActiveRoomToArray();
    return JSON.stringify({
      version: 3,
      projectName: state.projectName || 'Home Studio',
      activeRoomId: state.activeRoomId,
      rooms: state.rooms,
      unit: state.unit,
      snap: state.snap,
      overlays: state.overlays,
    }, null, 2);
  }

  function buildAiRenderPrompt() {
    const isBath = state.roomType === 'bathroom';
    const activeRec = getActiveRoomRecord();
    const roomLabel = activeRec ? activeRec.name : (isBath ? 'Bathroom' : 'Kitchen');
    const { w, d, shape, notchW, notchD } = state.room;
    const t = state.theme || {};
    const h = state.heights || {};
    const wallNames = { n: 'North', e: 'East', s: 'South', w: 'West' };
    const walls = { n: [], e: [], s: [], w: [] };
    const freestanding = [];

    for (const it of state.items) {
      if (it.layer === 'counter') continue;
      if (it.type === 'island' || it.type === 'dining-table' || it.type === 'stool') {
        freestanding.push(it);
        continue;
      }
      const b = itemBox(it);
      const dists = [
        { k: 'n', v: b.y },
        { k: 's', v: d - b.y2 },
        { k: 'w', v: b.x },
        { k: 'e', v: w - b.x2 },
      ].sort((a, c) => a.v - c.v);
      const wall = dists[0].k;
      const pos = (wall === 'n' || wall === 's') ? it.cx : it.cy;
      walls[wall].push({ item: it, pos });
    }

    const wallLines = ['n', 'e', 's', 'w'].map((wk) => {
      const ops = state.openings
        .filter((o) => o.wall === wk)
        .sort((a, b) => a.offset - b.offset)
        .map((o) => `${o.w}" ${o.name} (offset ${Math.round(o.offset)}")`);
      const items = walls[wk]
        .sort((a, b) => a.pos - b.pos)
        .map(({ item }) => `${Math.round(item.w)}" ${item.name}`);
      const parts = [];
      if (ops.length) parts.push(`Openings: ${ops.join(', ')}`);
      else parts.push('Openings: NONE (solid wall)');
      if (items.length) parts.push(`Items (${wk === 'n' || wk === 's' ? 'West→East' : 'North→South'}): ${items.join(' → ')}`);
      return `- ${wallNames[wk]} wall (${wk === 'n' || wk === 's' ? formatDim(w, 'ft-in') : formatDim(d, 'ft-in')}): ${parts.join(' | ')}`;
    });

    const centerLines = freestanding.map((it) => {
      const orient = (it.rot === 90 || it.rot === 270) ? 'North–South' : 'East–West';
      if (it.type === 'island') {
        const seatingDir = { 0: 'South', 90: 'West', 180: 'North', 270: 'East' }[it.rot] || 'front';
        return `- Island: ${Math.round(it.w)}" × ${Math.round(it.d)}", long side runs ${orient}, ${it.stools || 0} counter stools on the ${seatingDir} overhang (${it.overhang || 0}" overhang).`;
      }
      if (it.type === 'dining-table') {
        return `- Dining Table: ${Math.round(it.w)}" × ${Math.round(it.d)}", long side runs ${orient}, ${it.sideChairs || 0} chairs per long side, ${it.endChairs || 0} end chairs.`;
      }
      return `- ${it.name}: ${Math.round(it.w)}" × ${Math.round(it.d)}".`;
    });

    const shapeNote = shape && shape !== 'rect'
      ? `L-shape room with ${notchW}" × ${notchD}" cutout at ${shape.toUpperCase()}`
      : 'Rectangular room';

    const paletteLines = isBath
      ? [
        `- Vanity & linen storage: ${t.baseColor || '#d0b38f'}`,
        `- Wall cabinets / medicine cabinet trim: ${t.upperColor || '#f3f1ec'}`,
        `- Vanity countertop: ${t.counterColor || '#f6f5f2'} honed stone`,
        `- Shower / wall tile: ${t.backsplashColor || '#eceae4'}`,
        `- Floor tile: ${t.floorColor || '#dcd8cf'}`,
        `- Painted walls: ${t.wallColor || '#f6f4ef'}`,
        `- Faucets, shower trim & hardware: ${t.hardware || '#b89445'}`,
      ]
      : [
        `- Base cabinets & tall units: ${t.baseColor || '#f6f8f2'} shaker doors`,
        `- Upper cabinets: ${t.upperColor || '#f1eee7'} shaker doors`,
        `- Island & dining table: ${t.islandColor || '#756161'}`,
        `- Countertops: ${t.counterColor || '#edeae2'} honed quartz`,
        `- Backsplash: ${t.backsplashColor || '#e7e4dc'} subway tile`,
        `- Floor: ${t.floorColor || '#d8c4b0'} wide-plank wood flooring`,
        `- Walls: ${t.wallColor || '#f3f0e9'} matte plaster`,
        `- Hardware & faucet: ${t.hardware || '#b89445'}`,
      ];

    const angleNames = isBath
      ? 'Angle 1: Corner A, Angle 2: Corner B, Angle 3: Vanity View, Angle 4: Overview'
      : 'Angle 1: Corner A, Angle 2: Corner B, Angle 3: Sink View, Angle 4: Overview';

    return [
      `Generate photorealistic interior architectural photographs (16:9 landscape, natural daylight, 24mm lens, straight vertical lines, no text/labels/watermarks) of the ${isBath ? 'bathroom' : 'kitchen'} "${roomLabel}" in project "${state.projectName || 'Home Studio'}".`,
      '',
      `ANGLES TO GENERATE: Create 1 photorealistic render matching EACH attached 3D angle PNG (${angleNames}). If your tool can only output 1 image per reply, start with Angle 1 and keep the exact same fixtures, colors, and materials across subsequent angles.`,
      '',
      'IMPORTANT: Use the attached 3D angle PNGs (especially overview) as strict geometry references. Follow every wall opening, fixture position, and orientation accurately. DO NOT invent extra windows, doors, or openings beyond those listed below.',
      '',
      `ROOM: ${formatDim(w, 'ft-in')} wide (West–East) × ${formatDim(d, 'ft-in')} deep (North–South), ${shapeNote}. Ceiling height ${h.ceiling || 96}", ${isBath ? 'vanity' : 'countertop'} height ${(h.baseCab || 34.5) + (h.counterThick || 1.5)}".`,
      '',
      'COLOR PALETTE & MATERIALS:',
      ...paletteLines,
      '',
      'WALL-BY-WALL LAYOUT:',
      ...wallLines,
      ...(centerLines.length ? ['', 'CENTER PIECES:', ...centerLines] : []),
    ].join('\n');
  }

  document.getElementById('btn-export').addEventListener('click', () => {
    syncActiveRoomToArray();
    jsonPreview.value = getExportPayload();
    if (aiPromptPreview) aiPromptPreview.value = buildAiRenderPrompt();
    const activeRec = getActiveRoomRecord();
    const activeName = activeRec ? activeRec.name : 'Current Room';
    const activeKind = state.roomType === 'bathroom' ? 'Bathroom' : 'Kitchen';
    const scopeNote = document.getElementById('export-scope-note');
    if (scopeNote) {
      if (state.rooms.length === 1) {
        scopeNote.innerHTML = `AI renders (4 PNGs + prompt): <strong>${escapeHtml(activeName)}</strong> (${activeKind})<br>Layout JSON: <strong>${escapeHtml(activeName)}</strong> (1 room)`;
      } else {
        const allNames = state.rooms.map((r) => r.name).join(', ');
        scopeNote.innerHTML = `AI renders (4 PNGs + prompt): <strong>${escapeHtml(activeName)}</strong> (${activeKind} — active tab)<br>Layout JSON: all <strong>${state.rooms.length} rooms</strong> (${escapeHtml(allNames)})`;
      }
    }
    const stepNote = document.getElementById('export-step-note');
    if (stepNote) {
      stepNote.innerHTML = `<b>3.</b> Upload the 4 downloaded 3D PNGs for <strong>${escapeHtml(activeName)}</strong> + paste the prompt into your AI tool.`;
    }
    const copyLabel = document.querySelector('#btn-copy-ai-prompt .btn-step-label');
    if (copyLabel) copyLabel.textContent = `Copy AI Prompt (${activeName})`;
    dialogExport.showModal();
  });

  document.getElementById('btn-copy-ai-prompt').addEventListener('click', async () => {
    const label = document.querySelector('#btn-copy-ai-prompt .btn-step-label');
    const activeRec = getActiveRoomRecord();
    const baseLabel = `Copy AI Prompt (${activeRec ? activeRec.name : 'Current Room'})`;
    try {
      await navigator.clipboard.writeText(buildAiRenderPrompt());
      if (label) {
        label.textContent = 'Copied!';
        setTimeout(() => { label.textContent = baseLabel; }, 1400);
      }
    } catch (_) {
      if (aiPromptPreview) aiPromptPreview.select();
    }
  });

  document.getElementById('btn-copy-json').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(getExportPayload());
      document.getElementById('btn-copy-json').textContent = 'Copied!';
      setTimeout(() => { document.getElementById('btn-copy-json').textContent = 'Copy JSON'; }, 1400);
    } catch (_) {
      jsonPreview.select();
    }
  });

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  document.getElementById('btn-export-json').addEventListener('click', () => {
    downloadBlob(new Blob([getExportPayload()], { type: 'application/json' }), `${getProjectSlug()}-layout.json`);
  });

  document.getElementById('btn-export-bundle').addEventListener('click', () => {
    downloadBlob(new Blob([getExportPayload()], { type: 'application/json' }), `${getProjectSlug()}-layout.json`);
    const k = ensure3D();
    if (k) {
      k.setData({ room: state.room, openings: state.openings, items: state.items }, state.theme, state.heights);
      k.captureFourAngles(getRoomSlug());
    }
  });

  function importLayoutFromFile(file, onSuccess) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const raw = JSON.parse(String(reader.result));
        const norm = normalizeProjectData(raw);
        if (!norm) throw new Error('Invalid layout file');
        const roomWord = norm.rooms.length === 1 ? '1 room' : `${norm.rooms.length} rooms`;
        const confirmed = await showConfirm({
          title: 'Replace Current Project?',
          message: `Uploading "${file.name}" (${roomWord}) will replace your current project and all current changes will be lost.`,
          confirmLabel: 'Replace Project',
          cancelLabel: 'Cancel',
          danger: true,
        });
        if (!confirmed) return;
        const fallbackName = file.name ? file.name.replace(/\.json$/i, '').replace(/[-_]+/g, ' ').trim() : '';
        state.projectName = norm.projectName || fallbackName || 'Home Studio';
        state.rooms = norm.rooms;
        if (norm.unit) { state.unit = norm.unit; unitSelect.value = norm.unit; }
        if (norm.snap !== undefined) { state.snap = norm.snap; snapSelect.value = String(norm.snap); }
        if (norm.overlays) state.overlays = { ...state.overlays, ...norm.overlays };
        historyByRoom.clear();
        const active = state.rooms.find((r) => r.id === norm.activeRoomId) || state.rooms[0];
        loadActiveRoomFromRecord(active);
        clearSelection();
        syncProjectTitle();
        syncRoomTypeUi();
        renderRoomTabs();
        renderCategoryTabs();
        renderCatalog();
        buildPresetsUi();
        pushHistory();
        zoomFit();
        renderAll();
        if (state.mode === '3d') renderThemePanel();
        if (onSuccess) onSuccess();
      } catch (err) {
        await showNotice({
          title: 'Could Not Import Layout',
          message: err.message || 'The selected file is not a valid layout JSON.',
        });
      }
    };
    reader.readAsText(file);
  }

  document.getElementById('input-import-json').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    importLayoutFromFile(file, () => dialogExport.close());
    e.target.value = '';
  });

  function buildStandaloneSvgString() {
    const margin = 32;
    const rw = state.room.w;
    const rd = state.room.d;
    const clone = svg.cloneNode(true);
    clone.setAttribute('viewBox', `${-margin} ${-margin} ${rw + margin * 2} ${rd + margin * 2}`);
    clone.setAttribute('width', String((rw + margin * 2) * 5));
    clone.setAttribute('height', String((rd + margin * 2) * 5));
    const vp = clone.querySelector('#viewport');
    vp.setAttribute('transform', 'translate(0,0) scale(1)');
    // Resolve key CSS vars for standalone viewing
    let raw = new XMLSerializer().serializeToString(clone);
    raw = raw
      .replace(/var\(--bg-room\)/g, '#ffffff')
      .replace(/var\(--bg-canvas\)/g, '#f7f5f0')
      .replace(/var\(--grid-minor\)/g, 'rgba(30,36,43,0.06)')
      .replace(/var\(--grid-major\)/g, 'rgba(30,36,43,0.13)')
      .replace(/var\(--dim-color\)/g, '#475569')
      .replace(/var\(--font-sans\)/g, 'sans-serif')
      .replace(/var\(--font-mono\)/g, 'monospace');
    return `<?xml version="1.0" encoding="UTF-8"?>\n${raw}`;
  }

  document.getElementById('btn-export-svg').addEventListener('click', () => {
    downloadBlob(new Blob([buildStandaloneSvgString()], { type: 'image/svg+xml' }), `${getProjectSlug()}-blueprint.svg`);
  });

  document.getElementById('btn-export-png').addEventListener('click', () => {
    const svgStr = buildStandaloneSvgString();
    const img = new Image();
    const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width || 1600;
      canvas.height = img.height || 1200;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#f7f5f0';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      canvas.toBlob((blob) => {
        if (blob) downloadBlob(blob, `${getProjectSlug()}-blueprint.png`);
      }, 'image/png');
    };
    img.src = url;
  });

  // ---- 3D Mode & Theme Panel ----
  function ensure3D() {
    if (!kitchen3d && window.Kitchen3D) {
      kitchen3d = window.Kitchen3D.create(
        document.getElementById('gl-canvas'),
        document.getElementById('view3d-error')
      );
      kitchen3d.setData({ room: state.room, openings: state.openings, items: state.items }, state.theme, state.heights);
      kitchen3d.setCameraPreset('corner-sw');
    }
    return kitchen3d;
  }

  function renderThemePanel() {
    if (!window.Kitchen3D) return;
    const isBath = state.roomType === 'bathroom';
    const presets = window.Kitchen3D.getThemePresetsForType
      ? window.Kitchen3D.getThemePresetsForType(state.roomType)
      : window.Kitchen3D.THEME_PRESETS;
    const t = state.theme;
    const h = state.heights;
    const colorRows = isBath
      ? [
        ['baseColor', 'Vanity & Storage'],
        ['upperColor', 'Wall / Med Cab'],
        ['counterColor', 'Vanity Top'],
        ['backsplashColor', 'Shower / Wall Tile'],
        ['floorColor', 'Floor Tile'],
        ['wallColor', 'Painted Walls'],
        ['hardware', 'Faucets & Hardware'],
      ]
      : [
        ['baseColor', 'Base Cabinets'],
        ['upperColor', 'Upper Cabinets'],
        ['islandColor', 'Island / Table'],
        ['counterColor', 'Countertop'],
        ['backsplashColor', 'Backsplash'],
        ['floorColor', 'Floor'],
        ['wallColor', 'Walls'],
        ['hardware', 'Hardware Metal'],
      ];

    themeContent.innerHTML = `
      <section class="insp-section">
        <h2 class="insp-title">Finish Themes</h2>
        <div class="theme-preset-list">
          ${presets.map((p) => `
            <button type="button" class="theme-preset-btn${t.id === p.id ? ' is-active' : ''}" data-theme-id="${p.id}">
              <span>${escapeHtml(p.name)}</span>
              <span class="theme-dots">
                <span class="theme-dot" style="background:${p.baseColor}"></span>
                <span class="theme-dot" style="background:${p.islandColor}"></span>
                <span class="theme-dot" style="background:${p.floorColor}"></span>
                <span class="theme-dot" style="background:${p.hardware}"></span>
              </span>
            </button>
          `).join('')}
        </div>
      </section>
      <section class="insp-section">
        <h2 class="insp-title">Custom Colors</h2>
        ${colorRows.map(([k, label]) => `
          <label class="color-row">
            <span>${label}</span>
            <input type="color" data-color-key="${k}" value="${t[k] || '#cccccc'}">
          </label>
        `).join('')}
      </section>
      <section class="insp-section">
        <h2 class="insp-title">Vertical Heights</h2>
        <label class="range-field">
          <span class="range-field-head"><span>Ceiling Height</span><span>${h.ceiling}"</span></span>
          <input type="range" min="84" max="144" step="6" data-height-key="ceiling" value="${h.ceiling}">
        </label>
        <label class="range-field">
          <span class="range-field-head"><span>${isBath ? 'Mirror / Wall Cab Top' : 'Upper Cabinet Top'}</span><span>${h.upperBottom + h.upperHeight}"</span></span>
          <input type="range" min="24" max="48" step="3" data-height-key="upperHeight" value="${h.upperHeight}">
        </label>
        <label class="checkbox-row">
          <input type="checkbox" id="chk-cutaway" ${!kitchen3d || kitchen3d.cutaway ? 'checked' : ''}>
          <span>Auto-hide front walls</span>
        </label>
      </section>
    `;

    themeContent.querySelectorAll('[data-theme-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = presets.find((x) => x.id === btn.dataset.themeId);
        if (!p) return;
        state.theme = { ...p };
        persist();
        sync3D();
        renderThemePanel();
      });
    });

    themeContent.querySelectorAll('[data-color-key]').forEach((inp) => {
      inp.addEventListener('input', () => {
        state.theme = { ...state.theme, id: 'custom', [inp.dataset.colorKey]: inp.value };
        persist();
        sync3D();
      });
    });

    themeContent.querySelectorAll('[data-height-key]').forEach((inp) => {
      inp.addEventListener('input', () => {
        state.heights = { ...state.heights, [inp.dataset.heightKey]: parseFloat(inp.value) };
        persist();
        sync3D();
        renderThemePanel();
      });
    });

    const cutChk = document.getElementById('chk-cutaway');
    if (cutChk) {
      cutChk.addEventListener('change', () => {
        if (kitchen3d) kitchen3d.setCutaway(cutChk.checked);
      });
    }
  }

  function sync3D() {
    if (state.mode === '3d') {
      const k = ensure3D();
      if (k) k.setData({ room: state.room, openings: state.openings, items: state.items }, state.theme, state.heights);
    }
  }

  function setMode(mode) {
    state.mode = mode;
    if (appShell) appShell.dataset.mode = mode;
    const is3d = mode === '3d';
    btnMode2d.classList.toggle('is-active', !is3d);
    btnMode2d.setAttribute('aria-pressed', String(!is3d));
    btnMode3d.classList.toggle('is-active', is3d);
    btnMode3d.setAttribute('aria-pressed', String(is3d));
    view3dStage.hidden = !is3d;
    hud2dBottom.hidden = is3d;
    inspectorContent.hidden = is3d;
    themeContent.hidden = !is3d;
    if (mobileTabInspLabel) mobileTabInspLabel.textContent = is3d ? 'Theme' : 'Edit';
    if (is3d) {
      if (ruler.active) setRulerActive(false);
      if (selector.active) setSelectToolActive(false);
      renderThemePanel();
      requestAnimationFrame(() => sync3D());
    } else {
      renderAll();
    }
  }

  document.querySelectorAll('.mobile-tab').forEach((btn) => {
    btn.addEventListener('click', () => setMobilePanel(btn.dataset.mobilePanel));
  });
  setMobilePanel('canvas');

  btnMode2d.addEventListener('click', () => setMode('2d'));
  btnMode3d.addEventListener('click', () => setMode('3d'));

  view3dStage.querySelectorAll('[data-cam]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = ensure3D();
      if (k) k.setCameraPreset(btn.dataset.cam);
      view3dStage.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('is-active', b === btn));
    });
  });
  document.getElementById('btn-3d-snapshot').addEventListener('click', () => {
    const k = ensure3D();
    if (k) k.downloadSnapshot(`${getRoomSlug()}-3d-${k.activeCam}.png`);
  });
  document.getElementById('btn-3d-snap-all').addEventListener('click', () => {
    const k = ensure3D();
    if (k) k.captureFourAngles(getRoomSlug());
  });

  // ---- Welcome / Startup Modal ----
  const WELCOME_KEY = 'kitchen-studio-hide-welcome';
  const dialogWelcome = document.getElementById('dialog-welcome');
  const chkWelcomeHide = document.getElementById('chk-welcome-hide');
  const btnWelcomeContinue = document.getElementById('btn-welcome-continue');
  const inputWelcomeName = document.getElementById('input-welcome-project-name');

  function applyWelcomeProjectName() {
    if (!inputWelcomeName) return;
    const val = inputWelcomeName.value.trim();
    if (val) state.projectName = val;
    else if (!state.projectName) state.projectName = 'Home Studio';
    syncProjectTitle();
    persist();
  }

  function hasSavedLayout() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const saved = JSON.parse(raw);
      if (!saved) return false;
      if (Array.isArray(saved.rooms) && saved.rooms.length > 0) return true;
      return !!(saved.room && saved.room.w && saved.room.d);
    } catch (_) {
      return false;
    }
  }

  function openWelcomeModal(btnLabel) {
    try { chkWelcomeHide.checked = localStorage.getItem(WELCOME_KEY) === '1'; } catch (_) { /* ignore */ }
    if (inputWelcomeName) {
      inputWelcomeName.value = (state.projectName === 'Home Studio' || state.projectName === 'Kitchen Studio')
        ? ''
        : (state.projectName || '');
    }
    btnWelcomeContinue.textContent = btnLabel || (hasSavedLayout() ? 'Continue Layout' : 'Use Default Layout');
    if (dialogWelcome && typeof dialogWelcome.showModal === 'function' && !dialogWelcome.open) {
      dialogWelcome.showModal();
    }
  }

  document.querySelectorAll('#welcome-room-type .room-type-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      welcomeRoomType = btn.dataset.roomType;
      document.querySelectorAll('#welcome-room-type .room-type-card').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
    });
  });

  btnWelcomeContinue.addEventListener('click', () => {
    applyWelcomeProjectName();
    if (!hadSavedBeforeBoot && welcomeRoomType === 'bathroom' && state.rooms.length === 1 && state.roomType !== 'bathroom') {
      const bath = createRoomRecord({ name: 'Primary Bath', roomType: 'bathroom', presetId: 'primary-bath' });
      state.rooms = [bath];
      historyByRoom.clear();
      loadActiveRoomFromRecord(bath);
      syncRoomTypeUi();
      renderRoomTabs();
      renderCategoryTabs();
      renderCatalog();
      buildPresetsUi();
      pushHistory();
      zoomFit();
      renderAll();
    }
  });
  if (inputWelcomeName) {
    inputWelcomeName.addEventListener('input', () => {
      state.projectName = inputWelcomeName.value.trim() || 'Home Studio';
      syncProjectTitle();
      persist();
    });
  }

  chkWelcomeHide.addEventListener('change', () => {
    try {
      if (chkWelcomeHide.checked) localStorage.setItem(WELCOME_KEY, '1');
      else localStorage.removeItem(WELCOME_KEY);
    } catch (_) { /* ignore */ }
  });

  document.getElementById('btn-help').addEventListener('click', () => openWelcomeModal());

  document.getElementById('btn-welcome-empty').addEventListener('click', () => {
    applyWelcomeProjectName();
    const isBath = welcomeRoomType === 'bathroom';
    const empty = createRoomRecord({
      name: isBath ? 'Primary Bath' : 'Main Kitchen',
      roomType: welcomeRoomType,
      presetId: isBath ? 'empty-bath' : 'empty',
    });
    state.rooms = [empty];
    historyByRoom.clear();
    loadActiveRoomFromRecord(empty);
    clearSelection();
    syncRoomTypeUi();
    renderRoomTabs();
    renderCategoryTabs();
    renderCatalog();
    buildPresetsUi();
    pushHistory();
    zoomFit();
    renderAll();
    dialogWelcome.close();
  });

  document.getElementById('input-welcome-import-json').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    importLayoutFromFile(file, () => dialogWelcome.close());
    e.target.value = '';
  });

  // ---- Boot ----
  function renderAll() {
    const metrics = renderCanvas();
    renderInspector(metrics);
    if (state.mode === '3d') sync3D();
  }

  const hadSavedBeforeBoot = hasSavedLayout();
  loadInitialState();
  syncProjectTitle();
  syncRoomTypeUi();
  renderRoomTabs();
  renderCategoryTabs();
  renderCatalog();
  buildPresetsUi();
  pushHistory();
  renderAll();
  requestAnimationFrame(() => {
    zoomFit();
    let hideWelcome = false;
    try { hideWelcome = localStorage.getItem(WELCOME_KEY) === '1'; } catch (_) { /* ignore */ }
    if (!hideWelcome) {
      openWelcomeModal(hadSavedBeforeBoot ? 'Continue Saved Layout' : 'Use Default Layout');
    }
  });
  window.addEventListener('resize', () => applyViewTransform());
})();
