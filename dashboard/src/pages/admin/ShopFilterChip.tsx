// "Shop: Fresh Laundry ×" above a list filtered to one shop (?shop_id=12), with its name looked up.

import { Link } from 'react-router'
import { useAdminShop } from '../../api/adminQueries'

export function ShopFilterChip({ shopId, onClear }: { shopId: number; onClear: () => void }) {
  const shop = useAdminShop(shopId).data
  return (
    <p className="mb-4 flex items-center gap-2 text-sm">
      <span className="text-slate-600">Only shop:</span>
      <Link to={`/admin/shops/${shopId}`} className="font-medium text-brand-700 hover:underline">{shop?.name ?? `#${shopId}`}</Link>
      <button type="button" onClick={onClear} aria-label="Show every shop"
        className="rounded-full px-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900">×</button>
    </p>
  )
}
