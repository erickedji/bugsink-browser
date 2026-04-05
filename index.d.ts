export type ThirdPartyBehaviour =
  | 'drop-error-if-contains-third-party-frames'
  | 'drop-error-if-exclusively-contains-third-party-frames'
  | 'apply-tag-if-contains-third-party-frames'
  | 'apply-tag-if-exclusively-contains-third-party-frames';

export type BugsinkFrame = {
  filename?: string;
  function?: string;
};

export type BugsinkException = {
  type?: string;
  value?: string;
  stacktrace?: {
    frames?: BugsinkFrame[];
  };
};

export type BugsinkEvent = {
  message?: string;
  transaction?: string;
  logentry?: {
    formatted?: string;
  };
  request?: {
    url?: string;
  };
  exception?: {
    values?: BugsinkException[];
  };
};

export type BugsinkHint = {
  originalException?: unknown;
};

export type BugsinkSdk = {
  init: (args: any) => unknown;
  thirdPartyErrorFilterIntegration?: (options: {
    filterKeys: string[];
    behaviour: ThirdPartyBehaviour;
  }) => unknown;
};

export type BugsinkInitOptions = {
  sentry: BugsinkSdk;
  appName: string;
  dsn?: string;
  enabled?: boolean;
  environment?: string;
  release?: string;
  sendDefaultPii?: boolean;
  initialTags?: Record<string, string>;
  extraIgnoreErrors?: Array<string | RegExp>;
  thirdPartyFilterApplicationKey?: string;
  thirdPartyFilterBehaviour?: ThirdPartyBehaviour;
};

export function initBugsinkBrowser(options: BugsinkInitOptions): boolean;
export function shouldIgnoreBugsinkEvent(
  event: BugsinkEvent,
  hint: BugsinkHint,
  extraIgnoreErrors?: Array<string | RegExp>,
): boolean;
export function trimToUndefined(value: string | undefined): string | undefined;
