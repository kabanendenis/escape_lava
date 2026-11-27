export async function incrementLaunchCount(): Promise<number | null> {
  try {
    const key = 'escape_lava_launch_count';
    const count = Number(localStorage.getItem(key) ?? 0) + 1;
    localStorage.setItem(key, String(count));
    return count;
  } catch {
    return null;
  }
}

export function setLaunchCountText(count: number | null): void {
  const el = document.getElementById('launch-counter');
  if (!el) return;

  if (count === null) {
    el.style.display = 'none';
    return;
  }

  el.textContent = `Запуски: ${count}`;
}
