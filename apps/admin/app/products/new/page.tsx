import { ProductForm } from "@/components/product-form";
import { requireAdmin } from "@/lib/auth";
import { createProductAction } from "../actions";

export default async function NewProductPage() {
  await requireAdmin();

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Add product</h1>
      <ProductForm action={createProductAction} submitLabel="Add product" />
    </div>
  );
}
