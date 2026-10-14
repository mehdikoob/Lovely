import { nextSortOrder, sortByOrder } from '@/domain/catalog'
import { formatAmountInput } from '@/domain/money'
import type { ProductForm, ProductValues } from '@/domain/schemas/catalog'
import type { CatalogData, Product, ProductInput } from '@/services/catalog.service'

/** Pré-remplit le formulaire à partir d'un produit existant, ou d'un produit vierge. */
export function productToForm(product: Product | null, data: CatalogData, defaultCategoryId: string): ProductForm {
  if (!product) {
    return {
      name: '',
      category_id: defaultCategoryId,
      kind: 'item',
      price: '',
      active: true,
      has_menu: false,
      menu_supplement: '',
      menu_label: '',
      variants: [],
      formula_description: '',
      formula_items: [],
    }
  }

  const formula = data.formulas.find((f) => f.product_id === product.id)
  const items = formula ? sortByOrder(data.formulaItems.filter((i) => i.formula_id === formula.id)) : []

  return {
    name: product.name,
    category_id: product.category_id,
    kind: product.kind,
    price: formatAmountInput(product.price_cents),
    active: product.active,
    has_menu: product.menu_supplement_cents !== null,
    menu_supplement: product.menu_supplement_cents === null ? '' : formatAmountInput(product.menu_supplement_cents),
    menu_label: product.menu_label ?? '',
    variants: sortByOrder(data.variants.filter((v) => v.product_id === product.id)).map((v) => ({
      id: v.id,
      name: v.name,
      active: v.active,
      isNew: false,
    })),
    formula_description: formula?.description ?? '',
    formula_items: items.map((i) => ({
      id: i.id,
      label: i.label,
      quantity: String(i.quantity),
      item_type: i.item_type,
    })),
  }
}

/** Valeurs validées → données à enregistrer. */
export function formToInput(
  values: ProductValues,
  product: Product | null,
  productId: string,
  data: CatalogData,
): ProductInput {
  const siblings = data.products.filter((p) => p.category_id === values.category_id)
  const keepOrder = product !== null && product.category_id === values.category_id
  return {
    id: productId,
    isNew: product === null,
    category_id: values.category_id,
    name: values.name,
    kind: values.kind,
    price_cents: values.price,
    menu_supplement_cents: values.menu_supplement_cents,
    menu_label: values.menu_label,
    active: values.active,
    sort_order: keepOrder ? product.sort_order : nextSortOrder(siblings),
    variants: values.variants.map((v, i) => ({ ...v, sort_order: i + 1 })),
    formula:
      values.kind === 'formula'
        ? {
            description: values.formula_description,
            items: values.formula_items.map((item, i) => ({ ...item, sort_order: i + 1 })),
          }
        : null,
  }
}
