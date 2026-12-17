export const importSamples = [
  {collection:'inventory', label:'Inventory', file:'demo-inventory.xlsx', detail:'Create stock items with SKUs, locations, unit costs, and reorder levels.'},
  {collection:'movements', label:'Opening stock', file:'demo-stock-movements.xlsx', detail:'Import after Inventory to add opening quantities and a reservation.'},
  {collection:'orders', label:'Orders', file:'demo-orders.xlsx', detail:'Practice with delivered, pending, and refunded orders.'},
  {collection:'expenses', label:'Expenses', file:'demo-expenses.xlsx', detail:'Practice with shipping, packaging, advertising, and software costs.'},
] as const;
