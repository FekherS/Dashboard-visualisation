import { PAGE_SIZE, getTotalPages } from '../utils/pagination.js'

function PaginationControls({
  currentPage,
  label,
  onPageChange,
  pageSize = PAGE_SIZE,
  totalItems,
}) {
  const totalPages = getTotalPages(totalItems, pageSize)
  if (totalPages <= 1) return null

  const firstItem = (currentPage - 1) * pageSize + 1
  const lastItem = Math.min(currentPage * pageSize, totalItems)

  return (
    <nav aria-label={`${label} pagination`} className="list-pagination">
      <span>Showing {firstItem}-{lastItem} of {totalItems}</span>
      <div>
        <button
          className="small-button"
          disabled={currentPage === 1}
          onClick={() => onPageChange(currentPage - 1)}
          type="button"
        >
          Previous
        </button>
        <span>Page {currentPage} of {totalPages}</span>
        <button
          className="small-button"
          disabled={currentPage === totalPages}
          onClick={() => onPageChange(currentPage + 1)}
          type="button"
        >
          Next
        </button>
      </div>
    </nav>
  )
}

export default PaginationControls
