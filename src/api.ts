const TOKEN_KEY = 'hengjiantong_crm_token';

export function getStoredToken(): string {
  return window.sessionStorage.getItem(TOKEN_KEY) || '';
}

export function setStoredToken(token: string): void {
  if (token) {
    window.sessionStorage.setItem(TOKEN_KEY, token);
  } else {
    window.sessionStorage.removeItem(TOKEN_KEY);
  }
}

export async function apiRequest<T = unknown>(
  path: string,
  options: { method?: string; body?: unknown; requireAuth?: boolean } = {}
): Promise<T> {
  const { method = 'GET', body, requireAuth = true } = options;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (requireAuth) {
    const token = getStoredToken();
    if (!token) {
      throw new Error('请先登录本地 CRM 账号。');
    }
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  if (!res.ok) {
    const errObj = data as { error?: string; duplicate?: unknown };
    const err = new Error(errObj?.error || `请求失败 (${res.status})`) as Error & {
      status?: number;
      duplicate?: unknown;
    };
    err.status = res.status;
    err.duplicate = errObj?.duplicate;
    throw err;
  }

  return data as T;
}

export async function downloadAuthorizedCsv(type: 'customers' | 'settlements'): Promise<void> {
  const token = getStoredToken();
  const res = await fetch(`/api/export/${type}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const errJson = await res.json().catch(() => ({ error: '导出权限校验失败' }));
    throw new Error(errJson.error || '禁止导出数据');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `hengjiantong_${type}_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
