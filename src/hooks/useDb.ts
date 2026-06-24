import type { DbConnection } from '../module_bindings';

export function useDbConnection(): DbConnection | null {
  return window.__db_conn;
}

export function useReducers(): DbConnection['reducers'] | null {
  return window.__db_conn?.reducers ?? null;
}
