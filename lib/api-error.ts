export interface ClassifiedError {
  title: string;
  message: string;
}

const DB_ERROR_PATTERN =
  /database|supabase|postgres|pg_|sql|relation|schema|connection refused|timeout|econnrefused|not configured/i;

/**
 * Classifies an API or network failure into a clear user-facing category
 * (Database Error, Server Error, Client Error, or Network Error).
 */
export function classifyApiError(
  res: Response | null,
  rawMessage?: string,
  fallback = 'An unexpected error occurred.'
): ClassifiedError {
  const message = rawMessage?.trim() || fallback;

  if (!res) {
    if (DB_ERROR_PATTERN.test(message)) {
      return { title: 'Database Error', message };
    }
    return {
      title: 'Network Error',
      message: message || 'Unable to reach the server. Please check your connection.',
    };
  }

  if (res.status === 503 || DB_ERROR_PATTERN.test(message)) {
    return { title: 'Database Error', message };
  }

  if (res.status >= 500) {
    return { title: 'Server Error', message };
  }

  if (res.status >= 400) {
    return { title: 'Client Error', message };
  }

  return { title: 'Error', message };
}
