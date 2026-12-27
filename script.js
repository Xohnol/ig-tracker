const button = document.getElementById('copy-btn');
const errorText = document.getElementById('copy-error');
const LABEL = 'Copy Script';
let trackerCode = '';
let resetTimer;

function showError(message) {
    errorText.textContent = message;
    errorText.hidden = false;
}

fetch('tracker.js')
    .then(response => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.text();
    })
    .then(text => {
        trackerCode = text;
        button.textContent = LABEL;
        button.disabled = false;
    })
    .catch(err => {
        console.error('Could not load tracker.js:', err);
        button.textContent = 'Script not available';
        showError('The script could not be loaded. Check your connection and reload the page.');
    });

async function copyText(text) {
    if (navigator.clipboard) return navigator.clipboard.writeText(text);

    // Fallback for pages opened without HTTPS.
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    document.body.appendChild(area);
    area.select();
    const copied = document.execCommand('copy');
    area.remove();
    if (!copied) throw new Error('execCommand copy failed');
}

button.addEventListener('click', async () => {
    try {
        await copyText(trackerCode);
    } catch (err) {
        showError('The browser blocked copying. Allow clipboard access and try again.');
        return;
    }
    errorText.hidden = true;
    button.textContent = '✓ Copied!';
    clearTimeout(resetTimer);
    resetTimer = setTimeout(() => { button.textContent = LABEL; }, 2000);
});
