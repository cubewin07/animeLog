// Runs before first paint: the overlay must be dark and transparent from its first frame.
document.documentElement.dataset.host = new URLSearchParams(location.search).get('host') || 'tab';
