-- CreateTable
CREATE TABLE "DeletedProduct" (
    "productId" TEXT NOT NULL,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeletedProduct_pkey" PRIMARY KEY ("productId")
);
