import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Package } from "lucide-react";

import { EmptyState, panel } from "@/components/dash";
import { ProductEditor, toUiProduct } from "@/components/product-editor";
import { Button } from "@/components/ui/button";
import { listProducts } from "@/lib/store.functions";
import { pageHead } from "@/lib/head";

const productsOptions = queryOptions({
  queryKey: ["products"],
  queryFn: async () => (await listProducts()).map(toUiProduct),
});

export const Route = createFileRoute("/_dashboard/products_/$id")({
  head: () => pageHead("Edit product", "Edit product details, pricing, stock and GST."),
  loader: ({ context }) => context.queryClient.ensureQueryData(productsOptions),
  component: EditProduct,
});

function EditProduct() {
  const { id } = Route.useParams();
  const { data: products } = useSuspenseQuery(productsOptions);
  const product = products.find((p) => p.id === id);

  if (!product) {
    return (
      <section className={panel}>
        <EmptyState
          icon={Package}
          title="Product not found"
          description="This product may have been deleted or moved."
        >
          <Button asChild variant="outline">
            <Link to="/products">Back to products</Link>
          </Button>
        </EmptyState>
      </section>
    );
  }

  return <ProductEditor product={product} />;
}
