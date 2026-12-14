'use strict';

(() => {
  const api = window.lastra;
  if (!api?.onMacroChoice) return;
  const dialog = document.getElementById('macro-choice');
  const options = document.getElementById('macro-choice-options');
  const prompt = document.getElementById('macro-choice-title');
  const status = document.getElementById('macro-choice-status');
  const cancel = document.getElementById('macro-choice-cancel');
  const t = (value) => window.LastraI18n?.t(value) ?? value;
  let active;
  function button(label, tap) {
    const key = document.createElement('button');
    key.type = 'button';
    key.textContent = label;
    key.addEventListener('click', tap);
    return key;
  }

  // This is a touch keyboard, not an editable field. The deck stays non-activating.
  function keyboard() {
    const output = document.createElement('output');
    const keys = document.createElement('div');
    keys.className = 'macro-keyboard';
    let upper = false;
    function draw() {
      const letters = "1234567890qwertyuiopasdfghjkl'zxcvbnm,.-àèéìòù_@!?";
      keys.replaceChildren(...Array.from(upper ? letters.toUpperCase() : letters, (letter) =>
        button(letter, () => { if (output.value.length < 120) output.value += letter; })));
    }
    draw();
    const tools = document.createElement('div');
    tools.className = 'macro-key-tools';
    tools.append(button('⇧', () => { upper = !upper; draw(); }),
      button(t('Space'), () => { if (output.value.length < 120) output.value += ' '; }),
      button('⌫', () => { output.value = output.value.slice(0, -1); }),
      button(t('Confirm'), () => { if (output.value.trim()) void answer(output.value); }));
    options.replaceChildren(output, keys, tools);
  }

  function multiple(choices) {
    const selected = new Set();
    const buttons = choices.map(({ id, label }) => {
      const key = button(label, () => {
        if (selected.has(id)) selected.delete(id);
        else selected.add(id);
        key.setAttribute('aria-pressed', String(selected.has(id)));
      });
      key.setAttribute('aria-pressed', 'false');
      return key;
    });
    options.replaceChildren(...buttons, button(t('Confirm'), () => {
      if (selected.size) void answer([...selected]);
    }));
  }
  let busy = false;

  async function answer(id) {
    if (!active || busy) return;
    const { token } = active;
    busy = true;
    for (const button of dialog.querySelectorAll('button')) button.disabled = true;
    try {
      const accepted = await api.answerMacroChoice(token, id);
      if (active?.token === token && accepted !== true) status.textContent = 'That choice is no longer available.';
    } catch {
      if (active?.token === token) status.textContent = 'Could not send the choice.';
    } finally {
      if (active?.token === token) {
        busy = false;
        for (const button of dialog.querySelectorAll('button')) button.disabled = false;
      }
    }
  }

  cancel.addEventListener('click', () => void answer(null));
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    void answer(null);
  });
  api.onMacroChoice((next) => {
    dialog.classList.toggle('has-keyboard', next?.mode === 'text');
    active = next;
    busy = false;
    cancel.disabled = false;
    if (!next) {
      if (dialog.open) dialog.close();
      options.replaceChildren();
      status.textContent = prompt.textContent = '';
      return;
    }
    status.textContent = '';
    prompt.textContent = next.prompt;
    if (next.mode === 'text') keyboard();
    else if (next.mode === 'multiple') multiple(next.choices);
    else options.replaceChildren(...next.choices.map(({ id, label }) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.addEventListener('click', () => void answer(id));
      return button;
    }));
    if (!dialog.open) dialog.showModal();
  });
})();
