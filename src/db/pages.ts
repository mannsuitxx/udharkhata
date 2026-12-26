export interface PageKey {
  server_updated_at: string;
  id: string;
}

export async function* pages<T extends PageKey>(read: (after?: PageKey) => Promise<T[]>) {
  let after: PageKey | undefined;
  for (;;) {
    const rows = await read(after);
    if (!rows.length) return;
    const last = rows[rows.length - 1];
    if (last.id === after?.id && last.server_updated_at === after.server_updated_at) {
      throw new Error('Sync page did not advance');
    }
    yield rows;
    after = last;
  }
}
