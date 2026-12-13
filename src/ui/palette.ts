// Command palette (Cmd+K / Ctrl+K): every command and setting in one
// searchable list. Commands are rebuilt each time it opens, so their labels,
// checkmarks and disabled states always match the game.

export interface PaletteCommand {
  id: string;
  group: string;
  label: string;
  hint?: string;
  keywords?: string;
  checked?: boolean;
  disabled?: boolean;
  run: () => void;
}

export const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export const shortcutLabel = isMac ? '⌘K' : 'Ctrl+K';

export class Palette {
  private root: HTMLElement;
  private input: HTMLInputElement;
  private list: HTMLElement;
  private commands: PaletteCommand[] = [];
  private shown: PaletteCommand[] = [];
  private active = 0;
  private returnFocus: Element | null = null;

  constructor(private getCommands: () => PaletteCommand[]) {
    this.root = document.createElement('div');
    this.root.className = 'palette-backdrop';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="palette" role="dialog" aria-modal="true" aria-label="Commands">
        <input class="palette-input" type="text" placeholder="Type a command or setting…" autocomplete="off" spellcheck="false"
               role="combobox" aria-expanded="true" aria-controls="palette-list" />
        <ul class="palette-list" id="palette-list" role="listbox"></ul>
        <p class="palette-foot"><kbd>↑</kbd><kbd>↓</kbd> choose <kbd>Enter</kbd> run <kbd>Esc</kbd> close</p>
      </div>`;
    document.body.append(this.root);
    this.input = this.root.querySelector('input')!;
    this.list = this.root.querySelector('ul')!;

    this.root.addEventListener('mousedown', (e) => {
      if (e.target === this.root) this.close();
    });
    this.input.addEventListener('input', () => {
      this.active = 0;
      this.renderList();
    });
    this.input.addEventListener('keydown', (e) => this.onKey(e));

    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        this.toggle();
      }
    });
  }

  get isOpen() {
    return !this.root.hidden;
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  open() {
    this.returnFocus = document.activeElement;
    this.commands = this.getCommands();
    this.input.value = '';
    this.root.hidden = false;
    this.renderList();
    // Start on the first command that can run.
    this.active = Math.max(0, this.shown.findIndex((c) => !c.disabled));
    this.highlight();
    this.input.focus();
  }

  close() {
    if (!this.isOpen) return;
    this.root.hidden = true;
    if (this.returnFocus instanceof HTMLElement) this.returnFocus.focus();
  }

  private onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.close();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      this.move(e.key === 'ArrowDown' ? 1 : -1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      this.runAt(this.active);
    }
  }

  private move(step: number) {
    const n = this.shown.length;
    if (!n) return;
    for (let i = 1; i <= n; i++) {
      const next = (this.active + step * i + n * n) % n;
      if (!this.shown[next].disabled) {
        this.active = next;
        break;
      }
    }
    this.highlight();
  }

  private runAt(i: number) {
    const cmd = this.shown[i];
    if (!cmd || cmd.disabled) return;
    this.close();
    cmd.run();
  }

  private renderList() {
    const q = this.input.value.trim().toLowerCase();
    this.shown = q ? this.commands.filter((c) => matches(q, `${c.group} ${c.label} ${c.keywords ?? ''}`)) : this.commands;
    this.list.replaceChildren();
    let group = '';
    this.shown.forEach((c, i) => {
      if (c.group !== group) {
        group = c.group;
        const h = document.createElement('li');
        h.className = 'palette-group';
        h.setAttribute('role', 'presentation');
        h.textContent = group;
        this.list.append(h);
      }
      const li = document.createElement('li');
      li.className = 'palette-item';
      li.id = `palette-${c.id}`;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-disabled', String(!!c.disabled));
      if (c.checked !== undefined) li.setAttribute('aria-checked', String(c.checked));
      const mark = document.createElement('span');
      mark.className = 'palette-mark';
      mark.textContent = c.checked ? '✓' : '';
      const label = document.createElement('span');
      label.className = 'palette-label';
      label.textContent = c.label;
      li.append(mark, label);
      if (c.hint) {
        const hint = document.createElement('span');
        hint.className = 'palette-hint';
        hint.textContent = c.hint;
        li.append(hint);
      }
      li.addEventListener('mousemove', () => {
        if (this.active !== i && !c.disabled) {
          this.active = i;
          this.highlight();
        }
      });
      li.addEventListener('click', () => this.runAt(i));
      this.list.append(li);
    });
    if (!this.shown.length) {
      const empty = document.createElement('li');
      empty.className = 'palette-empty';
      empty.textContent = 'No matching commands.';
      this.list.append(empty);
    }
    this.highlight();
  }

  private highlight() {
    this.shown.forEach((c, i) => {
      const li = document.getElementById(`palette-${c.id}`);
      li?.classList.toggle('active', i === this.active);
      li?.setAttribute('aria-selected', String(i === this.active));
      if (i === this.active) {
        li?.scrollIntoView({ block: 'nearest' });
        this.input.setAttribute('aria-activedescendant', li?.id ?? '');
      }
    });
  }
}

/** Every word of the query appears somewhere in the text. */
function matches(query: string, text: string): boolean {
  const hay = text.toLowerCase();
  return query.split(/\s+/).every((w) => hay.includes(w));
}
