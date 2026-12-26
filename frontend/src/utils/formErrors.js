export const fieldError = (t, error) => {
  const message = error?.message;
  if (!message) return undefined;
  if (!message.startsWith('{')) return t(message);
  try {
    const { key, raw, ...params } = JSON.parse(message);
    return raw ?? t(key, params);
  } catch {
    return message;
  }
};

export const serverMessage = raw => JSON.stringify({ raw });
