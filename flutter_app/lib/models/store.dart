class Store {
  final String slug;
  final String name;
  final String area;
  final String upiId;
  final List<String> productIds;

  const Store({
    required this.slug,
    required this.name,
    required this.area,
    required this.upiId,
    required this.productIds,
  });

  factory Store.fromJson(Map<String, dynamic> json) {
    final rawIds = json['productIds'] as List<dynamic>? ?? [];
    return Store(
      slug: (json['slug'] ?? '').toString(),
      name: (json['name'] ?? '').toString(),
      area: (json['area'] ?? '').toString(),
      upiId: (json['upiId'] ?? '').toString(),
      productIds: rawIds.map((e) => e.toString()).toList(),
    );
  }
}
