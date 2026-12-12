document.addEventListener('DOMContentLoaded', async () => {
  const form = document.getElementById('settings-form');
  const targetInput = document.getElementById('target-minutes');
  const repeatInput = document.getElementById('repeat-minutes');
  const repeatField = document.getElementById('repeat-field');
  const showTargetInput = document.getElementById('show-target');
  const resetButton = document.getElementById('reset');
  const statusEl = document.getElementById('status');
  let statusTimer = null;

  function showStatus(message, isError = false) {
    clearTimeout(statusTimer);
    statusEl.textContent = message;
    statusEl.classList.toggle('error', isError);
    if (!isError) statusTimer = setTimeout(() => (statusEl.textContent = ''), 2000);
  }

  function render(settings) {
    targetInput.value = settings.targetMinutes;
    repeatInput.value = settings.repeatMinutes;
    form.elements.overTimeAction.value = settings.overTimeAction;
    showTargetInput.checked = settings.showTarget;
    updateRepeatField();
  }

  function isValidMinutes(input) {
    const value = input.valueAsNumber;
    return !Number.isNaN(value) && value >= GMT_MINUTES_LIMITS.min && value <= GMT_MINUTES_LIMITS.max;
  }

  // The roast interval only matters when roasts are on.
  function updateRepeatField() {
    const roastsOn = form.elements.overTimeAction.value === 'roast';
    repeatInput.disabled = !roastsOn;
    repeatField.classList.toggle('disabled', !roastsOn);
  }

  async function save() {
    updateRepeatField();
    // Don't save while a number box is empty or out of range; say what's wrong instead.
    // (Values in between half minutes are fine: they're rounded when saved.)
    let hasError = false;
    for (const input of [targetInput, repeatInput]) {
      const invalid = !input.disabled && !isValidMinutes(input);
      input.classList.toggle('invalid', invalid);
      hasError ||= invalid;
    }
    if (hasError) {
      showStatus('Enter a number of minutes between 0.5 and 60.', true);
      return;
    }
    const saved = await gmtSaveSettings({
      targetMinutes: targetInput.value,
      repeatMinutes: repeatInput.disabled ? (await gmtLoadSettings()).repeatMinutes : repeatInput.value,
      overTimeAction: form.elements.overTimeAction.value,
      showTarget: showTargetInput.checked,
    });
    // Show the value actually stored (e.g. 2.3 becomes 2.5) without fighting the user's typing.
    if (document.activeElement !== targetInput) targetInput.value = saved.targetMinutes;
    if (document.activeElement !== repeatInput) repeatInput.value = saved.repeatMinutes;
    showStatus('Saved');
  }

  form.addEventListener('input', save);
  form.addEventListener('change', save);
  // Tidy the number once the user leaves the box.
  for (const input of [targetInput, repeatInput]) {
    input.addEventListener('blur', async () => {
      if (isValidMinutes(input)) render(await gmtLoadSettings());
    });
  }

  resetButton.addEventListener('click', async () => {
    targetInput.classList.remove('invalid');
    repeatInput.classList.remove('invalid');
    render(await gmtSaveSettings(GMT_DEFAULT_SETTINGS));
    showStatus('Settings reset to defaults');
  });

  render(await gmtLoadSettings());
});
