const asyncHandler = require("../../utils/asyncHandler");
const Warehouse = require("../../models/Warehouse");
const StockItem = require("../../models/StockItem");
const { parsePagination, buildPageMeta } = require("../../utils/pagination");

class WarehousesController {
  create = asyncHandler(async (req, res) => {
    const warehouse = await Warehouse.create(req.body);
    res.status(201).json({ success: true, data: { warehouse } });
  });

  // Small, bounded, admin-managed collection — fetched whole, no pagination.
  list = asyncHandler(async (req, res) => {
    const warehouses = await Warehouse.list();
    res.json({ success: true, data: warehouses });
  });

  update = asyncHandler(async (req, res) => {
    const warehouse = await Warehouse.update(req.params.id, req.body);
    res.json({ success: true, data: { warehouse } });
  });

  deactivate = asyncHandler(async (req, res) => {
    await Warehouse.deactivate(req.params.id);
    res.json({ success: true });
  });

  // PUT, not POST — re-saving the same (warehouse, product) updates the
  // quantity instead of creating a duplicate stock row.
  upsertStock = asyncHandler(async (req, res) => {
    const stockItem = await StockItem.upsert({
      warehouseId: req.params.id,
      productId: req.body.productId,
      quantityOnHand: req.body.quantityOnHand,
    });
    res.status(201).json({ success: true, data: { stockItem } });
  });

  listStock = asyncHandler(async (req, res) => {
    const pagination = parsePagination(req.validatedQuery);
    const filters = { warehouseId: req.params.id, productId: req.validatedQuery.productId };

    const [data, totalCount] = await Promise.all([StockItem.list({ ...pagination, ...filters }), StockItem.count(filters)]);

    res.json({ success: true, data, meta: buildPageMeta(pagination, totalCount) });
  });
}

module.exports = WarehousesController;
