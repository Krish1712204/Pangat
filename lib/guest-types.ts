// Everything the guest's phone receives. Only what it needs: no restaurant
// id, no station ids, no staff, nothing about other tables.
import type { GuestMenu } from "@/lib/guest-cart";
import type { OrderStatus, Stage, Visit } from "@/lib/guest-status";

export type GuestLine = { name: string; options: string; qty: number; stage: Stage | null };

export type GuestOrder = {
  id: string;
  no: number;
  status: OrderStatus;
  stage: Stage;
  /** Shown only while staff have not checked the order. */
  code: string | null;
  lines: GuestLine[];
};

export type GuestBill = {
  lines: { name: string; options: string; qty: number; totalPaise: number }[];
  subtotalPaise: number;
  discountPaise: number;
  discountPercent: number;
  gstRate: number;
  cgstPaise: number;
  sgstPaise: number;
  roundOffPaise: number;
  totalPaise: number;
};

export type GuestStatus = {
  visit: Visit;
  orders: GuestOrder[];
  bill: GuestBill | null;
  waiterCalled: boolean;
  payRequested: boolean;
  paid: { method: string; invoiceNo: string } | null;
};

export type GuestPage = {
  restaurantName: string;
  tableLabel: string;
  menu: GuestMenu;
  /** Another phone's visit at this table is paid but not cleared yet. */
  tablePaid: boolean;
  /** This phone's visit, from its cookie. */
  status: GuestStatus | null;
};

/** What POST /t/[token]/api/order answers. */
export type OrderAnswer =
  | { result: "placed"; orderId: string; status: GuestStatus }
  | { result: "prices_changed"; menu: GuestMenu; message: string }
  | { result: "unavailable"; menu: GuestMenu; removed: { key: string; dishId: string; name: string }[]; message: string }
  | { result: "refused"; code: string; message: string; status?: GuestStatus | null; tablePaid?: boolean };
