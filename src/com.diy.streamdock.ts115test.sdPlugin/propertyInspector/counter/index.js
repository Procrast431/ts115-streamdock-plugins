/// <reference path="../utils/common.js" />
/// <reference path="../utils/action.js" />

// Settings panel for the Counter key.
// $local = false: the page is in English and is not auto-translated.
// $back = false: the panel shows as soon as settings arrive.
const $local = false, $back = false, $dom = {
    main: $('.sdpi-wrapper'),
    step: $('#step'),
    reset: $('#reset'),
    status: $('#status')
};

const $propEvent = {
    didReceiveSettings({ settings }) {
        $dom.step.value = settings.step || 1;
        $dom.status.textContent = `Connected - count is ${settings.count || 0}`;
    },
    sendToPropertyInspector() { }
};

$dom.step.on('change', () => {
    const step = Math.max(1, parseInt($dom.step.value, 10) || 1);
    $dom.step.value = step;
    $settings.step = step;
});

$dom.reset.on('click', () => {
    $websocket.sendToPlugin({ reset: true });
    $dom.status.textContent = 'Connected - count is 0';
});
