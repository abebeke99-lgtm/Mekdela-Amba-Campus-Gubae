const EVENT_NAME = 'mekdela:departments-updated';
const CHANNEL_NAME = 'mekdela-departments';
let channel;

function getChannel() {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (!channel) channel = new BroadcastChannel(CHANNEL_NAME);
  return channel;
}

export function notifyDepartmentsUpdated() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(EVENT_NAME));
  getChannel()?.postMessage({ type: 'updated' });
}

export function subscribeToDepartmentUpdates(callback) {
  if (typeof window === 'undefined') return () => {};
  const onLocalUpdate = () => callback();
  const onBroadcastUpdate = (event) => {
    if (event.data?.type === 'updated') callback();
  };
  window.addEventListener(EVENT_NAME, onLocalUpdate);
  const broadcast = getChannel();
  broadcast?.addEventListener('message', onBroadcastUpdate);
  return () => {
    window.removeEventListener(EVENT_NAME, onLocalUpdate);
    broadcast?.removeEventListener('message', onBroadcastUpdate);
  };
}
