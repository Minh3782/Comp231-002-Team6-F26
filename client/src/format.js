// U5: timestamps show the date and the time of day, e.g. "Dec 3, 2026, 9:41 PM" (in the viewer's locale)
export const formatDateTime = (value) =>
  value
    ? new Date(value).toLocaleString(undefined, {
        year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
      })
    : '';
