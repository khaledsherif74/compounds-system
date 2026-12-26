export const buildCreateLogPayload = values => {
  const payload = {
    plateNumber: values.plateNumber.trim(),
    action: values.action,
    direction: values.direction,
  };
  const reason = values.reason.trim();
  const imagePath = values.imagePath.trim();
  if (reason) payload.reason = reason;
  if (imagePath) payload.imagePath = imagePath;
  return payload;
};
