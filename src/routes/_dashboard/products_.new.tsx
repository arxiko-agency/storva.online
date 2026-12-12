import { createFileRoute } from "@tanstack/react-router";

import { ProductEditor } from "@/components/product-editor";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/_dashboard/products_/new")({
  head: () => pageHead("Add product", "Add a product to your STORVA store."),
  component: NewProduct,
});

function NewProduct() {
  return <ProductEditor />;
}
