import { notFound } from "next/navigation";
import { DeleteProduct } from "@/components/delete-product";
import { ProductForm } from "@/components/product-form";
import { getStock } from "@/lib/api/inventory";
import { getProduct } from "@/lib/api/products";
import { requireAdmin } from "@/lib/auth";
import { deleteProductAction, updateProductAction } from "../actions";

export default async function EditProductPage({ params }: PageProps<"/products/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const [product, stock] = await Promise.all([getProduct(id), getStock(id)]);
  if (!product) notFound();

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Edit {product.name}</h1>
      <ProductForm
        action={updateProductAction.bind(null, product.id)}
        initial={{
          name: product.name,
          description: product.description,
          price: product.price,
          sku: product.sku,
          stock: String(stock),
        }}
        submitLabel="Save changes"
      />
      <DeleteProduct action={deleteProductAction.bind(null, product.id)} name={product.name} />
    </div>
  );
}
