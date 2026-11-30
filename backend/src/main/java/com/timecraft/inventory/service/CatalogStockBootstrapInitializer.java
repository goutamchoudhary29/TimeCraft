package com.timecraft.inventory.service;

import com.timecraft.inventory.entity.Inventory;
import com.timecraft.inventory.repository.InventoryRepository;
import com.timecraft.product.entity.Product;
import com.timecraft.product.entity.ProductVariant;
import com.timecraft.product.repository.ProductRepository;
import com.timecraft.product.repository.ProductVariantRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * Ensures all existing and imported products have active variants and healthy vault stock (>= 10 units)
 * so products in production never display as "Out of Stock" or "Unavailable" due to missing inventory rows.
 */
@Slf4j
@Component
@Order(50)
@RequiredArgsConstructor
public class CatalogStockBootstrapInitializer implements ApplicationRunner {

    private final ProductRepository productRepository;
    private final ProductVariantRepository variantRepository;
    private final InventoryRepository inventoryRepository;

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        int variantsCreated = 0;
        int inventoryCreated = 0;
        int inventoryRestored = 0;

        List<Product> products = productRepository.findAll();
        for (Product product : products) {
            if (product.isDeleted()) {
                continue;
            }
            List<ProductVariant> variants = product.getVariants();
            boolean hasActiveVariant = variants != null && variants.stream().anyMatch(v -> v.isActive() && !v.isDeleted());
            if (!hasActiveVariant) {
                ProductVariant defaultVariant = ProductVariant.builder()
                        .product(product)
                        .sku(product.getSku() + "-DEF")
                        .name(product.getName() + " — Standard")
                        .dialColor(product.getDialColor())
                        .strapMaterial(product.getStrapMaterial())
                        .displayOrder(0)
                        .active(true)
                        .deleted(false)
                        .build();
                variantRepository.save(defaultVariant);
                if (product.getVariants() != null) {
                    product.getVariants().add(defaultVariant);
                }
                variantsCreated++;
            }
        }

        List<ProductVariant> allVariants = variantRepository.findAll();
        for (ProductVariant variant : allVariants) {
            if (variant.isDeleted()) {
                continue;
            }
            var optInv = inventoryRepository.findByVariantId(variant.getId());
            if (optInv.isEmpty()) {
                Inventory inv = Inventory.builder()
                        .variant(variant)
                        .quantityOnHand(10)
                        .quantityReserved(0)
                        .lowStockThreshold(3)
                        .build();
                inventoryRepository.save(inv);
                inventoryCreated++;
            } else {
                Inventory inv = optInv.get();
                if (inv.getQuantityOnHand() <= 0 && inv.getQuantityReserved() == 0) {
                    inv.setQuantityOnHand(10);
                    inventoryRepository.save(inv);
                    inventoryRestored++;
                }
            }
        }

        if (variantsCreated > 0 || inventoryCreated > 0 || inventoryRestored > 0) {
            log.info("Catalog stock bootstrap completed: created {} variants, created {} inventory rows, restored {} zero-stock inventory records.",
                    variantsCreated, inventoryCreated, inventoryRestored);
        } else {
            log.info("Catalog stock bootstrap check passed: all product variants have vault stock.");
        }
    }
}
