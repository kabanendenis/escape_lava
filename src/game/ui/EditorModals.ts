import {
  ACCENT_ACTIVE_CSS,
  ACCENT_CSS,
  ACCENT_TEXT_CSS,
  BG_CSS,
  BORDER_CSS,
  FONT_BODY,
  FONT_DISPLAY,
  INFO_TEXT_CSS,
  OVERLAY_CSS,
  RADIUS_LG,
  RADIUS_MD,
  RADIUS_SM,
  SUCCESS_TEXT_CSS,
  SURFACE_2_CSS,
  SURFACE_CSS,
  TEXT_CSS,
} from './theme';

type Meta = { name: string; author: string };

function ensureEditorModalStyles(): void {
  if (document.getElementById('editor-modal-styles')) return;
  const style = document.createElement('style');
  style.id = 'editor-modal-styles';
  style.textContent = `
    .el-modal-backdrop{position:fixed;inset:0;z-index:50;background:${OVERLAY_CSS};display:flex;align-items:center;justify-content:center;font-family:${FONT_BODY},system-ui,sans-serif}
    .el-modal-card{width:min(520px,92vw);padding:24px;border-radius:${RADIUS_LG}px;background:linear-gradient(145deg,${SURFACE_CSS},${SURFACE_2_CSS});border:1px solid ${BORDER_CSS};box-shadow:0 22px 80px rgba(0,0,0,.55);color:${TEXT_CSS}}
    .el-modal-card h2{margin:0 0 16px;font-family:'${FONT_DISPLAY}',sans-serif;font-size:24px;color:${TEXT_CSS};text-align:center}
    .el-modal-card input,.el-modal-card textarea{box-sizing:border-box;width:100%;margin:7px 0 12px;padding:11px 13px;border-radius:${RADIUS_MD}px;border:1px solid ${BORDER_CSS};outline:none;background:${BG_CSS};color:${TEXT_CSS};font-size:16px}
    .el-modal-card textarea{min-height:76px;resize:vertical;word-break:break-all}
    .el-modal-row{display:flex;gap:10px;justify-content:center;margin-top:14px}
    .el-modal-btn{border:1px solid ${BORDER_CSS};border-radius:${RADIUS_MD}px;padding:10px 18px;background:${SURFACE_2_CSS};color:${TEXT_CSS};font-weight:800;cursor:pointer}
    .el-modal-btn.primary{background:linear-gradient(180deg,${ACCENT_CSS},${ACCENT_ACTIVE_CSS});border-color:${ACCENT_TEXT_CSS}}
    .el-modal-note{min-height:20px;text-align:center;color:${SUCCESS_TEXT_CSS};font-weight:700}
    .el-modal-code{max-height:92px;overflow:auto;padding:9px;border-radius:${RADIUS_SM}px;background:${BG_CSS};color:${INFO_TEXT_CSS};font-size:11px;word-break:break-all}`;
  document.head.appendChild(style);
}

function modalShell(content: string): { backdrop: HTMLDivElement; close: () => void } {
  ensureEditorModalStyles();
  const backdrop = document.createElement('div');
  backdrop.className = 'el-modal-backdrop';
  backdrop.innerHTML = `<div class="el-modal-card">${content}</div>`;
  document.body.appendChild(backdrop);
  return { backdrop, close: () => backdrop.remove() };
}

export function promptLevelMetaModal(initial: Meta): Promise<Meta | null> {
  return new Promise((resolve) => {
    const { backdrop, close } = modalShell(`
      <h2>НАСТРОЙКИ УРОВНЯ</h2>
      <label>Название<input id="el-level-name" maxlength="32" value=""></label>
      <label>Автор<input id="el-level-author" maxlength="20" value=""></label>
      <div class="el-modal-row"><button class="el-modal-btn primary" id="el-save">Сохранить</button><button class="el-modal-btn" id="el-cancel">Отмена</button></div>`);
    const name = backdrop.querySelector<HTMLInputElement>('#el-level-name')!;
    const author = backdrop.querySelector<HTMLInputElement>('#el-level-author')!;
    name.value = initial.name;
    author.value = initial.author;
    const finish = (value: Meta | null) => {
      close();
      window.removeEventListener('keydown', onKey, true);
      resolve(value);
    };
    const save = () =>
      finish({
        name: name.value.trim().slice(0, 32) || 'Мой уровень',
        author: author.value.trim().slice(0, 20) || 'Игрок',
      });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') finish(null);
      if (event.key === 'Enter') save();
    };
    backdrop.querySelector('#el-save')!.addEventListener('click', save);
    backdrop.querySelector('#el-cancel')!.addEventListener('click', () => finish(null));
    window.addEventListener('keydown', onKey, true);
    name.focus();
    name.select();
  });
}

export async function openShareLevelModal(url: string, code: string): Promise<void> {
  return new Promise((resolve) => {
    const { backdrop, close } = modalShell(`
      <h2>ПОДЕЛИТЬСЯ УРОВНЕМ</h2>
      <textarea readonly id="el-share-url"></textarea>
      <div class="el-modal-code"></div>
      <div class="el-modal-note" id="el-copy-note"></div>
      <div class="el-modal-row"><button class="el-modal-btn primary" id="el-copy">Скопировать ссылку</button><button class="el-modal-btn" id="el-close">Закрыть</button></div>`);
    const textarea = backdrop.querySelector<HTMLTextAreaElement>('#el-share-url')!;
    textarea.value = url;
    backdrop.querySelector('.el-modal-code')!.textContent = code;
    const note = backdrop.querySelector<HTMLDivElement>('#el-copy-note')!;
    const finish = () => {
      close();
      window.removeEventListener('keydown', onKey, true);
      resolve();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || event.key === 'Enter') finish();
    };
    backdrop.querySelector('#el-copy')!.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(url);
      } catch {
        textarea.select();
        document.execCommand('copy');
      }
      note.textContent = 'Скопировано ✓';
    });
    backdrop.querySelector('#el-close')!.addEventListener('click', finish);
    window.addEventListener('keydown', onKey, true);
  });
}

export function promptImportLevelModal(): Promise<string | null> {
  return new Promise((resolve) => {
    const { backdrop, close } = modalShell(`
      <h2>ВСТАВИТЬ КОД УРОВНЯ</h2>
      <textarea id="el-import" placeholder="Вставь ссылку или код уровня..."></textarea>
      <div class="el-modal-row"><button class="el-modal-btn primary" id="el-load">Загрузить</button><button class="el-modal-btn" id="el-cancel">Отмена</button></div>`);
    const input = backdrop.querySelector<HTMLTextAreaElement>('#el-import')!;
    const finish = (value: string | null) => {
      close();
      window.removeEventListener('keydown', onKey, true);
      resolve(value);
    };
    const extract = () => {
      const raw = input.value.trim();
      if (!raw) return null;
      try {
        const parsed = new URL(raw);
        return parsed.searchParams.get('level') || raw;
      } catch {
        const match = raw.match(/[?&]level=([^&\s]+)/);
        return decodeURIComponent(match?.[1] ?? raw);
      }
    };
    const accept = () => finish(extract());
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') finish(null);
      if (event.key === 'Enter' && !event.shiftKey) accept();
    };
    backdrop.querySelector('#el-load')!.addEventListener('click', accept);
    backdrop.querySelector('#el-cancel')!.addEventListener('click', () => finish(null));
    window.addEventListener('keydown', onKey, true);
    input.focus();
  });
}
