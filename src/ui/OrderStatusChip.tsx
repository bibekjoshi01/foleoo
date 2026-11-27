import { statusLabels, type OrderStatus } from "../../shared/orders.js";
import "./order-status.css";

export default function OrderStatusChip({ status }: { status: OrderStatus }) {
  return (
    <span className={`order-status order-status-${status}`}>
      {statusLabels[status]}
    </span>
  );
}
