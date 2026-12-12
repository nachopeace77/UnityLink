const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ul', {
  saveUrl: (url) => ipcRenderer.invoke('ul:saveUrl', url),
});

window.addEventListener('DOMContentLoaded', () => {
  const input = document.getElementById('url');
  const btn = document.getElementById('go');
  const err = document.getElementById('err');

  const submit = async () => {
    let v = (input.value || '').trim();
    if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
    try {
      // eslint-disable-next-line no-new
      new URL(v);
    } catch (_) {
      err.textContent = 'Esa dirección no parece válida.';
      return;
    }
    btn.disabled = true;
    err.textContent = '';
    const res = await window.ul.saveUrl(v);
    if (res && res.error) {
      btn.disabled = false;
      err.textContent = res.error;
    }
  };

  btn.addEventListener('click', submit);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
});
