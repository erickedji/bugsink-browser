const browserNoiseMarkers = [
  'chrome-extension://',
  'moz-extension://',
  'safari-web-extension://',
  '@user-script:',
  '@webkit-masked-url',
  'global code@',
];

const ignoredExactMessages = new Set([
  'Script error.',
  'Load failed',
  'Failed to fetch',
  "undefined is not an object (evaluating 'a.L')",
  'ResizeObserver loop completed with undelivered notifications.',
  "Failed to execute 'transaction' on 'IDBDatabase': The database connection is closing.",
]);

const ignoredMessageFragments = [
  ' zaloJSV2',
  "x-apple-ql-id: 'unsafe-inline'",
  'Object Not Found Matching Id',
];

const wasmNoiseMarkers = [
  'Build with -sASSERTIONS for more info',
  'WebAssembly is not defined',
  "Can't find variable: WebAssembly",
];

const legacyWasmUserAgentMarkers = [
  'Zalo iOS',
  'Android 8.',
  'Android 7.',
  'Android 6.',
  'Safari/5',
  'Safari/604',
  'Safari/605',
  'AppleWebKit/605',
  'YandexRenderResourcesBot',
];

const defaultIgnoredPatterns = [
  'Script error.',
  'Load failed',
  'Failed to fetch',
  /ResizeObserver loop completed with undelivered notifications\./,
  /Object Not Found Matching Id/,
];

const initializedApps = new Set();

export function initBugsinkBrowser(options) {
  const dsn = trimToUndefined(options.dsn);
  const enabled = options.enabled ?? Boolean(dsn);

  if (!enabled || !dsn || initializedApps.has(options.appName)) {
    return false;
  }

  const integrations = [];
  if (options.thirdPartyFilterApplicationKey && options.sentry.thirdPartyErrorFilterIntegration) {
    integrations.push(
      options.sentry.thirdPartyErrorFilterIntegration({
        filterKeys: [options.thirdPartyFilterApplicationKey],
        behaviour: options.thirdPartyFilterBehaviour ?? 'drop-error-if-contains-third-party-frames',
      }),
    );
  }

  options.sentry.init({
    dsn,
    environment: trimToUndefined(options.environment),
    release: trimToUndefined(options.release),
    sendDefaultPii: options.sendDefaultPii ?? false,
    integrations,
    ignoreErrors: [...defaultIgnoredPatterns, ...(options.extraIgnoreErrors ?? [])],
    beforeSend(event, hint) {
      if (shouldIgnoreBugsinkEvent(event, hint, options.extraIgnoreErrors ?? [])) {
        return null;
      }

      return event;
    },
    initialScope: {
      tags: {
        app: options.appName,
        ...(options.initialTags ?? {}),
      },
    },
  });

  initializedApps.add(options.appName);
  return true;
}

export function shouldIgnoreBugsinkEvent(event, hint, extraIgnoreErrors = []) {
  const messages = collectMessages(event, hint);
  const blob = messages.join('\n');
  const message = firstDefined([
    event.message,
    event.exception?.values?.[0]?.value,
    event.exception?.values?.[0]?.type,
  ]);

  if (matchesAnyMessage(message, [...defaultIgnoredPatterns, ...extraIgnoreErrors])) {
    return true;
  }

  if (
    message === 'Importing a module script failed.' ||
    isChunkLoadNoise(blob) ||
    hasBrowserNoiseMarker(blob) ||
    hasIgnoredExactMessage(messages) ||
    ignoredMessageFragments.some((marker) => blob.includes(marker)) ||
    isLegacyWasmNoise(blob) ||
    isInvalidGetImageDataState(blob)
  ) {
    return true;
  }

  if (hasBrowserNoiseMarker(event.request?.url ?? '')) {
    return true;
  }

  for (const exception of event.exception?.values ?? []) {
    for (const frame of exception.stacktrace?.frames ?? []) {
      if (hasBrowserNoiseMarker(frame.filename ?? '') || hasBrowserNoiseMarker(frame.function ?? '')) {
        return true;
      }
    }
  }

  return false;
}

export function trimToUndefined(value) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function collectMessages(event, hint) {
  const parts = new Set();
  const originalException = hint.originalException;

  const push = (value) => {
    const normalized = normalizeString(value);
    if (normalized) {
      parts.add(normalized);
    }
  };

  push(event.message);
  push(event.request?.url);
  push(event.transaction);
  push(event.logentry?.formatted);

  for (const exception of event.exception?.values ?? []) {
    push(exception.type);
    push(exception.value);
    for (const frame of exception.stacktrace?.frames ?? []) {
      push(frame.filename);
      push(frame.function);
    }
  }

  if (originalException instanceof Error) {
    push(originalException.message);
    push(originalException.stack);
  } else {
    push(originalException);
  }

  return [...parts];
}

function normalizeString(value) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (value instanceof Error) return `${value.name}: ${value.message}\n${value.stack ?? ''}`;

  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function matchesAnyMessage(message, patterns) {
  if (!message) return false;

  return patterns.some((pattern) =>
    typeof pattern === 'string' ? message.includes(pattern) : pattern.test(message),
  );
}

function hasBrowserNoiseMarker(value) {
  return browserNoiseMarkers.some((marker) => value.includes(marker));
}

function hasIgnoredExactMessage(messages) {
  return messages.some((message) => ignoredExactMessages.has(message));
}

function isChunkLoadNoise(blob) {
  if (!blob.includes('/assets/') && !blob.includes('/static/')) {
    return false;
  }

  return (
    blob.includes('Failed to fetch dynamically imported module') ||
    blob.includes('ChunkLoadError') ||
    blob.includes("Unexpected token '<'")
  );
}

function isLegacyWasmNoise(blob) {
  if (!wasmNoiseMarkers.some((marker) => blob.includes(marker))) {
    return false;
  }

  if (typeof WebAssembly === 'undefined') {
    return true;
  }

  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent || '';
  return legacyWasmUserAgentMarkers.some((marker) => ua.includes(marker));
}

function isInvalidGetImageDataState(blob) {
  return blob.includes('getImageData') && blob.includes('InvalidStateError: The object is in an invalid state.');
}

function firstDefined(values) {
  return values.find((value) => Boolean(value));
}
