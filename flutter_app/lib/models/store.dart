class Store {
  final String slug;
  final String name;
  final String area;
  final String upiId;
  final List<String> productIds;
  final Map<String, int> quantities;

  const Store({
    required this.slug,
    required this.name,
    required this.area,
    required this.upiId,
    required this.productIds,
    this.quantities = const {},
  });

  factory Store.fromJson(Map<String, dynamic> json) {
    final rawIds = json['productIds'] as List<dynamic>? ?? [];
    final rawQty = json['quantities'] as Map<String, dynamic>? ?? {};
    final qtyMap = <String, int>{};
    rawQty.forEach((k, v) {
      qtyMap[k] = (v as num?)?.toInt() ?? 10;
    });
    return Store(
      slug: (json['slug'] ?? '').toString(),
      name: (json['name'] ?? '').toString(),
      area: (json['area'] ?? '').toString(),
      upiId: (json['upiId'] ?? '').toString(),
      productIds: rawIds.map((e) => e.toString()).toList(),
      quantities: qtyMap,
    );
  }
}

class CuratedList {
  final String id;
  final String name;
  final String description;
  final int count;

  const CuratedList({
    required this.id,
    required this.name,
    required this.description,
    required this.count,
  });

  factory CuratedList.fromJson(Map<String, dynamic> json) {
    return CuratedList(
      id: (json['id'] ?? '').toString(),
      name: (json['name'] ?? '').toString(),
      description: (json['description'] ?? '').toString(),
      count: (json['count'] as num?)?.toInt() ?? 0,
    );
  }
}
