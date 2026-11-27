export function promptPlayerNameModal(initialName: string): Promise<string | null> {
  const modal = document.getElementById('name-modal') as HTMLDivElement | null;
  const input = document.getElementById('name-input') as HTMLInputElement | null;
  const error = document.getElementById('name-error') as HTMLDivElement | null;
  const save = document.getElementById('name-save') as HTMLButtonElement | null;
  const skip = document.getElementById('name-skip') as HTMLButtonElement | null;
  if (!modal || !input || !error || !save || !skip) return Promise.resolve(null);

  return new Promise((resolve) => {
    const close = (value: string | null) => {
      modal.classList.remove('open');
      document.removeEventListener('keydown', onKey, true);
      save.onclick = skip.onclick = null;
      resolve(value);
    };
    const validate = () => {
      const name = input.value.trim();
      if (!/^[A-Za-z0-9_]{3,12}$/.test(name)) {
        error.textContent = 'Ник: 3–12 символов, только латиница, цифры и _';
        return null;
      }
      return name;
    };
    const submit = () => {
      const name = validate();
      if (name) close(name);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Enter') submit();
      if (event.key === 'Escape') close(null);
      event.stopPropagation();
    };
    input.value = initialName;
    error.textContent = '';
    save.onclick = submit;
    skip.onclick = () => close(null);
    document.addEventListener('keydown', onKey, true);
    modal.classList.add('open');
    setTimeout(() => {
      input.focus();
      input.select();
    }, 30);
  });
}
