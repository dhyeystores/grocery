class Product {
  final String productId;
  final String productName;
  final String brand;
  final String variant;
  final double price;
  final double mrp;
  final String imageUrl;
  final String categorySlug;

  const Product({
    required this.productId,
    required this.productName,
    required this.brand,
    required this.variant,
    required this.price,
    required this.mrp,
    required this.imageUrl,
    required this.categorySlug,
  });

  factory Product.fromJson(Map<String, dynamic> json) {
    final priceVal = (json['price'] as num?)?.toDouble() ?? 0.0;
    final mrpVal = (json['mrp'] as num?)?.toDouble() ?? priceVal;
    return Product(
      productId: (json['product_id'] ?? '').toString(),
      productName: (json['product_name'] ?? '').toString(),
      brand: (json['brand'] ?? 'Fresh').toString(),
      variant: (json['variant'] ?? '').toString(),
      price: priceVal,
      mrp: mrpVal,
      imageUrl: (json['image_url'] ?? '').toString(),
      categorySlug: (json['category_slug'] ?? '').toString(),
    );
  }
}

class CategoryItem {
  final String l0Cat;
  final String l1Cat;
  final String categorySlug;
  final int productCount;

  const CategoryItem({
    required this.l0Cat,
    required this.l1Cat,
    required this.categorySlug,
    required this.productCount,
  });

  factory CategoryItem.fromJson(Map<String, dynamic> json) {
    return CategoryItem(
      l0Cat: (json['l0_cat'] ?? '').toString(),
      l1Cat: (json['l1_cat'] ?? '').toString(),
      categorySlug: (json['category_slug'] ?? 'general').toString(),
      productCount: (json['product_count'] as num?)?.toInt() ?? 0,
    );
  }
}
