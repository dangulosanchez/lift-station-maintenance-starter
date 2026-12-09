// The symbol carries the response type for callers without adding anything to the request.
declare const responseType: unique symbol;

interface Endpoint<Response> {
  readonly path: string;
  readonly [responseType]?: Response;
}

export interface ApiQuery<Response> extends Endpoint<Response> {
  readonly method: 'GET';
}

export interface ApiMutation<Response> extends Endpoint<Response> {
  readonly method: 'POST' | 'PATCH';
  readonly body: object;
}

export function query<Response>(path: string): ApiQuery<Response> {
  return { path, method: 'GET' };
}

export function mutation<Response>(
  path: string, method: ApiMutation<Response>['method'], body: object,
): ApiMutation<Response> {
  return { path, method, body };
}
