export const DEFAULT_SETTINGS = {
  theme: 'dark',
  fontSize: 16,
  panelFontSize: 14,
  toolbarIconSize: 16,
  lineHeight: 1.65,
  maxWidth: 780,
  outlinePosition: 'right', // 'right' | 'bottom' | 'hidden'
  startupMode: 'newtab', // 'newtab' | 'readme' | 'last' | 'custom'
  startupPath: 'README.md',
  showNewTabTitle: true,
  autoSave: true,
  autoSaveInterval: 10,
  autoCollapsed: ['apps', 'backups', '.ipynb_checkpoints'],
  autoExpandDepth: 2,
  imageUploadDir: 'same',
  hiddenFolders: [],
  showHidden: false,
  accentColor: ''
};

export function computeCollapsedDirs(treeNodes, autoCollapsed = [], expandDepth = 2) {
  const autoSet = new Set(autoCollapsed || []);
  const maxDepth = Number.isInteger(expandDepth) && expandDepth >= 0 ? expandDepth : 2;
  const out = new Set(autoCollapsed || []);
  const walk = (nodes, depth) => {
    for (const n of nodes || []) {
      if (n.type === 'dir') {
        if (autoSet.has(n.path) || autoSet.has(n.name) || depth >= maxDepth) {
          out.add(n.path);
        }
        if (n.children?.length) walk(n.children, depth + 1);
      }
    }
  };
  walk(treeNodes, 1);
  return out;
}

export function loadSettings() {
  try {
    const raw = localStorage.getItem('vault-settings');
    if (!raw) return DEFAULT_SETTINGS;
    const p = JSON.parse(raw);
    return {
      ...DEFAULT_SETTINGS,
      ...p,
      theme: p.theme === 'light' ? 'light' : 'dark',
      fontSize: Number(p.fontSize) >= 10 && Number(p.fontSize) <= 50 ? Number(p.fontSize) : 16,
      panelFontSize: Number(p.panelFontSize) >= 10 && Number(p.panelFontSize) <= 36 ? Number(p.panelFontSize) : 14,
      toolbarIconSize: Number(p.toolbarIconSize) >= 12 && Number(p.toolbarIconSize) <= 32 ? Number(p.toolbarIconSize) : 16,
      lineHeight: Number(p.lineHeight) >= 1.3 && Number(p.lineHeight) <= 2.1 ? Number(p.lineHeight) : 1.65,
      maxWidth: Number(p.maxWidth) >= 560 && Number(p.maxWidth) <= 1040 ? Number(p.maxWidth) : 780,
      outlinePosition: ['right', 'bottom', 'hidden'].includes(p.outlinePosition) ? p.outlinePosition : 'right',
      showNewTabTitle: typeof p.showNewTabTitle === 'boolean' ? p.showNewTabTitle : true,
      autoSave: typeof p.autoSave === 'boolean' ? p.autoSave : DEFAULT_SETTINGS.autoSave,
      autoSaveInterval:
        Number.isInteger(Number(p.autoSaveInterval)) &&
        Number(p.autoSaveInterval) >= 1 &&
        Number(p.autoSaveInterval) <= 300
          ? Number(p.autoSaveInterval)
          : DEFAULT_SETTINGS.autoSaveInterval,
      autoCollapsed: Array.isArray(p.autoCollapsed) ? p.autoCollapsed : DEFAULT_SETTINGS.autoCollapsed,
      autoExpandDepth:
        Number.isInteger(Number(p.autoExpandDepth)) && Number(p.autoExpandDepth) >= 0 && Number(p.autoExpandDepth) <= 10
          ? Number(p.autoExpandDepth)
          : DEFAULT_SETTINGS.autoExpandDepth,
      imageUploadDir: ['same', 'assets', 'vault-assets'].includes(p.imageUploadDir)
        ? p.imageUploadDir
        : DEFAULT_SETTINGS.imageUploadDir,
      hiddenFolders: Array.isArray(p.hiddenFolders) ? p.hiddenFolders : [],
      showHidden: typeof p.showHidden === 'boolean' ? p.showHidden : false,
      accentColor: (() => {
        const valid = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
        if (Object.prototype.hasOwnProperty.call(p, 'accentColor')) {
          return valid(p.accentColor) ? p.accentColor : '';
        }
        // Migrate the older link-only color setting to the unified accent color.
        return valid(p.linkColor) ? p.linkColor : '';
      })()
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function resolveStartupPath(s) {
  const hash = decodeURIComponent(location.hash.slice(1) || '');
  if (hash) return hash;
  if (s.startupMode === 'readme') return 'README.md';
  if (s.startupMode === 'last') return localStorage.getItem('vault-last-path') || null;
  if (s.startupMode === 'custom') return s.startupPath.trim() || null;
  return null;
}
