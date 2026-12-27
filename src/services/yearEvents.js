const EVENT_NAME = 'mekdela:years-updated';
const CHANNEL_NAME = 'mekdela-years';
let channel;

function getChannel() {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (!channel) channel = new BroadcastChannel(CHANNEL_NAME);
  return channel;
}

export function notifyYearsUpdated() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(EVENT_NAME));
  getChannel()?.postMessage({ type: 'updated' });
}

export function subscribeToYearUpdates(listener) {
  if (typeof window === 'undefined') return () => {};
  const onLocalUpdate = () => listener();
  const onBroadcastUpdate = (event) => {
    if (event.data?.type === 'updated') listener();
  };
  window.addEventListener(EVENT_NAME, onLocalUpdate);
  const broadcast = getChannel();
  broadcast?.addEventListener('message', onBroadcastUpdate);
  return () => {
    window.removeEventListener(EVENT_NAME, onLocalUpdate);
    broadcast?.removeEventListener('message', onBroadcastUpdate);
  };
}
