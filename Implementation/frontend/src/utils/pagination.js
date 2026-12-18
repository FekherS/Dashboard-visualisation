export const PAGE_SIZE = 10

export function getTotalPages(totalItems, pageSize = PAGE_SIZE) {
  return Math.max(1, Math.ceil(totalItems / pageSize))
}

export function getPageItems(items, page, pageSize = PAGE_SIZE) {
  const start = (page - 1) * pageSize
  return items.slice(start, start + pageSize)
}
