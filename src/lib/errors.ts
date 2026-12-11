export type ApiErrorKind = "network" | "timeout" | "http" | "parse" | "aborted";

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number | null;

  constructor(kind: ApiErrorKind, message: string, status: number | null = null) {
    super(message);
    this.name = "ApiError";
    this.kind = kind;
    this.status = status;
  }
}

export interface ErrorDescription {
  title: string;
  hint: string;
}

export function describeError(error: unknown): ErrorDescription {
  if (!(error instanceof ApiError)) {
    return { title: "Something went wrong.", hint: "Please try again." };
  }
  switch (error.kind) {
    case "timeout":
      return {
        title: "The Environment Agency service took too long to respond.",
        hint: "It can be slow when many people are checking. Try again in a moment.",
      };
    case "network":
      return {
        title: "Could not reach the Environment Agency service.",
        hint: "Check your internet connection and try again.",
      };
    case "http":
      if (error.status === 404) {
        return { title: "That record was not found.", hint: "It may have been removed. Try another search." };
      }
      if (error.status === 429) {
        return { title: "Too many requests were sent to the service.", hint: "Wait a minute, then try again." };
      }
      if (error.status !== null && error.status >= 500) {
        return {
          title: `The Environment Agency service had a problem (error ${error.status}).`,
          hint: "This is on their side. Try again later.",
        };
      }
      return { title: `The service refused the request (error ${error.status ?? "unknown"}).`, hint: "Try again later." };
    case "parse":
      return {
        title: "The service sent data this page could not read.",
        hint: error.message || "Try again later.",
      };
    case "aborted":
      return { title: "The request was cancelled.", hint: "" };
  }
}
