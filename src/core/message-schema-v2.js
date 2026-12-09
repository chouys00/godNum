export const MAX_RUNTIME_MESSAGE_LENGTH = 40000;
export const MIN_BATCH_LOOKUP_COUNT = 1;
export const MAX_BATCH_LOOKUP_COUNT = 10;

export function validateRuntimeMessage(message) {
  if (isPlainObject(message) && ["MIXED_LOOKUP", "SELECT_CANDIDATE", "SKIP_ENTRY"].includes(message.type)) {
    try { if (JSON.stringify(message).length > MAX_RUNTIME_MESSAGE_LENGTH) return null; } catch { return null; }
    const keys = Object.keys(message).sort().join(",");
    if (typeof message.batchId !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/u.test(message.batchId)) return null;
    if (message.type === "MIXED_LOOKUP") {
      return keys === "batchId,input,type" && typeof message.input === "string" && message.input.length > 0 && message.input.length <= 5100 ? message.type : null;
    }
    if (typeof message.entryId !== "string" || !/^e[0-9]$/u.test(message.entryId)) return null;
    if (message.type === "SKIP_ENTRY") return keys === "batchId,entryId,type" ? message.type : null;
    return keys === "batchId,candidateId,entryId,type" && Number.isInteger(message.candidateId) && /^[0-9]{6}$/u.test(String(message.candidateId)) ? message.type : null;
  }
  if (!isPlainObject(message) || Object.keys(message).length !== 2) return null;
  if (message.type === "LOOKUP" && (typeof message.number !== "string" || message.number.length > 12)) return null;
  if (message.type === "BATCH_LOOKUP" && !isValidBatch(message.numbers)) return null;
  if (message.type !== "LOOKUP" && message.type !== "BATCH_LOOKUP") return null;
  try {
    if (JSON.stringify(message).length > MAX_RUNTIME_MESSAGE_LENGTH) return null;
  } catch {
    return null;
  }
  return message.type;
}

function isValidBatch(numbers) {
  return Array.isArray(numbers) &&
    numbers.length >= MIN_BATCH_LOOKUP_COUNT &&
    numbers.length <= MAX_BATCH_LOOKUP_COUNT &&
    numbers.every((number) => typeof number === "string" && /^[0-9]{6}$/u.test(number)) &&
    new Set(numbers).size === numbers.length;
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
