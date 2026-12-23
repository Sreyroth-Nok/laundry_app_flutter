# WashMate
## Product Requirements Document (PRD)

**Project Name:** WashMate
**Product Type:** Multi-Shop Laundry Service Platform
**Document Version:** 1.1
**Status:** Development Specification (revised)
**Target Platform:** Customer Mobile Application + Web Dashboard (Shop and Super Admin)
**Business Model:** Multiple Laundry Shops
**Pricing Model:** Per Kilogram (kg) + flat delivery fee
**Target Market:** Cambodia

---

## Changes from v1.0

| Area | Change |
|---|---|
| Pricing | Added minimum billable weight, flat delivery fee, rounding rules and currency (USD). |
| Pricing | Added a rule for when the actual weight is much higher than the estimate (customer approval). |
| Shops | Added service radius, opening hours, shop image, and a shop registration flow. |
| Roles | Added the `SHOP_STAFF` role and a `shop_members` table. Data isolation is checked through membership. |
| Statuses | Removed `Pickup Scheduled` (now part of `Confirmed`). Renamed `Washing` to `Processing`. Added `Price Approval Pending` and `Cancellation Requested`. Added a transition table. |
| Database | Orders now copy the service name, addresses, prices and fees. Added reasons, `updated_at`, unique constraints, rating summary, token tables and opening hours. |
| API | Removed a duplicate endpoint. Added addresses, profile, password reset, notifications, shop registration, the shop's own dashboard, reports, user suspension and refresh tokens. |
| Reliability | Order creation now uses an `Idempotency-Key`. |
| MVP | Added reviews, notifications, cancellation and address management to the MVP checklist. |
| Roadmap | Changed from frontend-first to vertical slices with an API contract in Week 1. Authorization is built in Week 2, not tested only in Week 8. |
| NFRs | Replaced vague targets with measurable ones. Added time zone, image storage and i18n. |
| Decisions | Added Section 17: defaults chosen in this revision that the team should confirm. |

---

# 1. Project Overview

## 1.1 Introduction

WashMate is a multi-shop laundry service platform that connects customers with laundry shops through a single mobile application.

Customers can discover nearby laundry shops, compare services and prices, book laundry pickup and delivery, track order progress, and pay for services.

Laundry shop owners and their staff manage shop information, services, prices, orders and payments through a web dashboard.

A Super Admin manages the whole platform, including shop approvals, user accounts and platform activity.

## 1.2 Problem Statement

Traditional laundry services often require customers to visit a physical shop to request services or check prices.

Common problems include:

- Customers have difficulty finding nearby laundry shops.
- Customers cannot easily compare laundry service prices.
- Booking a pickup requires phone calls or messaging.
- Customers have little information about order progress.
- Laundry shops manage orders and customer information by hand.
- Shop owners struggle to organize daily operations.

## 1.3 Proposed Solution

WashMate provides one platform where customers can find and book laundry services from multiple shops.

The system provides:

- Shop discovery and comparison.
- Online laundry booking.
- Pickup and delivery scheduling in time slots.
- Per-kilogram pricing with transparent estimated and final prices.
- Order status tracking.
- Payment records (Cash on Delivery in the MVP).
- A shop management dashboard.
- Centralized platform administration.

## 1.4 Project Objectives

1. Make laundry services easier to discover and access.
2. Allow customers to book laundry services online.
3. Help customers compare laundry shop prices.
4. Provide transparent order tracking and pricing.
5. Help laundry shops manage orders efficiently.
6. Provide a central platform for managing multiple shops.

---

# 2. Project Scope

## 2.1 In-Scope Features

### Customer Mobile Application
- Registration, login, logout and password reset.
- Profile management.
- Multiple saved addresses with a map pin.
- Browse, search and filter laundry shops.
- View shop details, services, prices and reviews.
- Create bookings with a pickup time slot.
- Approve or decline a final price that is much higher than the estimate.
- Cancel or request cancellation of orders.
- Track orders on a timeline.
- View order history and payment records.
- In-app notifications.
- Submit ratings and reviews.

### Shop Dashboard (Web)
- Shop registration and approval status.
- Owner and staff login.
- Manage shop profile, image, opening hours, service radius, delivery fee and minimum weight.
- Manage services and price per kilogram.
- Manage staff accounts (owner only).
- View, confirm or reject incoming orders.
- Handle cancellation requests.
- Record actual laundry weight.
- Update order status and delivery slot.
- Update payment status.
- View basic reports.

### Super Admin Dashboard (Web)
- Super Admin login.
- Review, approve or reject shop registrations.
- Suspend or reactivate shops.
- Suspend or reactivate user accounts.
- View all platform orders (read-only).
- Hide inappropriate reviews.
- View platform statistics.

The Shop Dashboard and the Super Admin Dashboard are **one React application**. After login, it shows the screens allowed for the user's role.

## 2.2 Out of Scope (Future Versions)

- Real-time delivery driver GPS tracking.
- Dedicated delivery driver application.
- AI-powered recommendations.
- Loyalty points and membership.
- Discount coupons and promotions.
- Online payment gateway integration.
- Live customer support chat.
- Advanced financial analytics.
- Multiple services in one order.
- Distance-based delivery fees.
- Push notifications (the MVP uses in-app notifications).

---

# 3. User Roles and Permissions

WashMate has four roles.

## 3.1 Customer (`CUSTOMER`)

Uses the mobile application.

**Permissions:**
- Register, log in, log out and reset their password.
- Manage their profile and addresses.
- View approved shops, their services, prices and reviews.
- Create bookings.
- Approve or decline a price increase.
- Cancel pending orders, or request cancellation of confirmed orders.
- Track orders and view order history.
- View their own payment records.
- Review their own completed orders.

## 3.2 Shop Owner (`SHOP_OWNER`)

Registers the shop and has full control over it.

**Permissions:**
- Everything a Shop Staff member can do.
- Edit the shop profile, opening hours, service radius, delivery fee and minimum weight.
- Create and edit services and prices.
- Add and remove staff accounts.
- View shop reports.

## 3.3 Shop Staff (`SHOP_STAFF`)

Added by a Shop Owner to run daily operations.

**Permissions:**
- View the orders of their shop.
- Confirm or reject orders.
- Approve or decline cancellation requests.
- Record actual weight.
- Update order status and delivery slot.
- Update payment status.

Staff cannot edit prices, the shop profile or staff accounts.

## 3.4 Super Admin (`SUPER_ADMIN`)

Controls the whole platform. Super Admin accounts are created by a seed script, not through public registration.

**Permissions:**
- Approve, reject, suspend and reactivate shops.
- Suspend and reactivate user accounts.
- View all orders (read-only; the Super Admin does not change order status).
- Hide reviews.
- View platform statistics.

## 3.5 Data Isolation Rule

A shop user (owner or staff) may access a shop's orders, customers, payments and reports **only if they have a row in `shop_members` for that shop**. The backend checks this on every request. It never trusts a `shop_id` sent by the client.

A shop sees a customer's name, phone number and address **only on orders placed with that shop**. Shops cannot browse or search customers.

---

# 4. Functional Requirements

## 4.1 Authentication and Accounts

**FR-01:** Customers register with name, phone number, password and an optional email.

**FR-02:** Users log in with their **phone number or email** and password, and can log out.

**FR-03:** Users can update their profile (name, email, phone, password).

**FR-04:** Customers can add, edit, delete and set a default address. Each address has a label, address text and a map pin (latitude and longitude).

**FR-05:** Users can reset a forgotten password using a one-time code sent to their email. SMS can be added later.

**FR-06:** A suspended user cannot log in. Their existing sessions end at the next token refresh.

## 4.2 Shop Registration and Approval

**FR-07:** A shop owner registers on the web dashboard with:
- Owner name, phone, email and password.
- Shop name, phone, address and map pin.
- Shop image.
- An optional business document image.

The system creates a `SHOP_OWNER` user and a shop with status `PENDING`.

**FR-08:** While the shop is `PENDING`, the owner can log in, see the approval status, and set up services and opening hours. The shop is not visible to customers.

**FR-09:** The Super Admin approves or rejects the shop. A rejection must include a reason, which the owner can see.

**FR-10:** The owner of a rejected shop can edit the details and resubmit. This sets the status back to `PENDING`.

**FR-11:** An approved shop needs at least one active service before customers can see it.

## 4.3 Shop Discovery

**FR-12:** Customers see a list of shops that are `APPROVED` and have at least one active service.

**FR-13:** Customers can search shops by name.

**FR-14:** Customers can filter and sort shops by:
- **Distance** from the selected address or current location.
- **Price** (lowest price per kg among the shop's services).
- **Rating.**

**FR-15:** A shop appears in results only if the customer's location is within the shop's service radius.

**FR-16:** Shop details include:
- Name and image.
- Address and map location.
- Phone number.
- Opening hours, and whether the shop is open now.
- Services with price per kg.
- Minimum weight and delivery fee.
- Average rating, number of reviews, and recent reviews.

## 4.4 Service Management

**FR-17:** Shop owners can create services with a name, description and price per kg.

**FR-18:** Shop owners can edit a service. A price change applies only to new orders.

**FR-19:** Shop owners can activate or deactivate a service. A service used in past orders is deactivated, never deleted.

Example:

| Service | Price |
|---|---:|
| Normal Washing | $1.00/kg |
| Washing + Drying | $1.50/kg |
| Washing + Ironing | $2.00/kg |
| Premium Care | $2.50/kg |

These prices are examples. Each shop sets its own.

## 4.5 Booking

**FR-20:** Each order is for exactly **one shop** and **one service**.

**FR-21:** The customer enters an estimated weight between 1 and 50 kg, in steps of 0.5 kg.

**FR-22:** The customer selects a pickup date and a **pickup time slot**, for example 9:00–11:00. Slots are generated from the shop's opening hours, in 2-hour windows, from tomorrow up to 7 days ahead. Same-day pickup is allowed if the slot starts at least 2 hours from now.

**FR-23:** The customer selects a pickup address and a delivery address from their saved addresses. Both must be within the shop's service radius.

**FR-24:** The customer may add notes, for example "separate white clothes".

**FR-25:** Before confirming, the customer sees the estimated price breakdown (Section 5.2).

**FR-26:** The system generates a unique order number in the format `WM-YYYYMMDD-XXXXXX`, where `XXXXXX` is 6 random uppercase letters or digits.

**FR-27:** The system copies the service name, price per kg, minimum weight, delivery fee and both addresses into the order. Later changes to the shop or addresses do not change existing orders.

**FR-28:** Order creation uses an `Idempotency-Key` header. Sending the same key again returns the original order instead of creating a new one.

**FR-29:** After booking, the customer sees a confirmation screen with the order number, estimated price and pickup slot.

## 4.6 Order Processing

**FR-30:** Shop users see new orders in the dashboard. The dashboard checks for new orders every 30 seconds and shows a badge.

**FR-31:** Shop users confirm or reject pending orders. A rejection must include a reason.

**FR-32:** After pickup, shop staff record the actual weight, rounded to 0.1 kg.

**FR-33:** The system calculates the final price (Section 5.2) and applies the price approval rule (Section 5.3).

**FR-34:** Shop users update the order status according to the allowed transitions (Section 6). Every change is stored in the status history with the user, time and an optional note.

**FR-35:** When an order is ready, shop users set a delivery date and time slot.

**FR-36:** Customers see the current status and a timeline of all changes.

## 4.7 Cancellation

**FR-37:** A customer can cancel a `PENDING` order immediately.

**FR-38:** A customer can request cancellation of a `CONFIRMED` order. The shop approves or declines the request.

**FR-39:** Orders that have been picked up cannot be cancelled by the customer, except by declining a price increase (Section 5.3).

**FR-40:** Every cancellation stores a reason and who cancelled it.

## 4.8 Payment

**FR-41:** The MVP supports **Cash on Delivery (COD)** only.

**FR-42:** A payment record with status `PENDING` is created with the order. Its amount is updated when the final price is calculated.

**FR-43:** Shop users mark the payment as `PAID` when they collect the cash.

**FR-44:** Customers can view the payment record for each order.

## 4.9 Notifications

**FR-45:** Customers receive an in-app notification when:
- The order is confirmed or rejected.
- A cancellation request is approved or declined.
- Laundry has been picked up.
- The final price needs their approval.
- Processing has started.
- Laundry is ready and a delivery slot is set.
- Laundry is out for delivery.
- Laundry has been delivered.
- The order is completed.

**FR-46:** Shop users receive an in-app notification when:
- A new order arrives.
- A customer requests cancellation.
- A customer approves or declines a price increase.

**FR-47:** Shop owners are notified when their shop is approved, rejected, suspended or reactivated.

**FR-48:** Users can mark notifications as read. Each notification opens the related order or shop.

## 4.10 Reviews and Ratings

**FR-49:** A customer can review a `COMPLETED` order **once**, within 30 days of completion.

**FR-50:** A review has a rating from 1 to 5 and an optional comment of up to 500 characters.

**FR-51:** Customers can view shop ratings and reviews.

**FR-52:** The shop's average rating and review count update when a review is added or hidden.

**FR-53:** The Super Admin can hide a review. Hidden reviews do not count in the average.

## 4.11 Reports

**FR-54:** Shop owners can view, for a chosen date range:
- Number of orders by status.
- Total paid revenue.
- Total kilograms processed.
- Revenue per day.

**FR-55:** The Super Admin can view:
- Number of shops by status.
- Number of customers.
- Number of orders by status.
- Total order value per day.

---

# 5. Business Rules

## 5.1 Multi-Shop Rules

1. Multiple laundry shops can register on WashMate.
2. In the MVP, each owner has exactly **one shop**.
3. Each shop manages its own services, prices, delivery fee, minimum weight and service radius.
4. Each order belongs to exactly one shop.
5. Shop users can access only their own shop's data (Section 3.5).
6. Only shops that are `APPROVED` and have an active service can receive bookings.
7. When a shop is suspended, it stops receiving new bookings. Its orders already in progress continue so customers get their laundry back.
8. The Super Admin can manage all shops.

## 5.2 Pricing Rules

**Currency:** USD. All amounts are stored as `DECIMAL(10,2)`.

**Rounding:**
- Weights are rounded to 0.1 kg.
- Money is rounded to $0.01, with halves rounded up.

**Formulas:**

```
Billable Weight  = max(Weight, Minimum Weight)
Laundry Subtotal = Billable Weight × Price per Kg
Total            = Laundry Subtotal + Delivery Fee
```

- **Estimated Total** uses the estimated weight.
- **Final Total** uses the actual weight.
- **Delivery Fee** is a flat amount per shop that covers both pickup and delivery. It can be $0.

**Example:**

- Service: Normal Washing at $1.00/kg
- Minimum weight: 3 kg
- Delivery fee: $1.00
- Estimated weight: 5 kg
- Actual weight: 6 kg

```
Estimated Total = (5 × $1.00) + $1.00 = $6.00
Final Total     = (6 × $1.00) + $1.00 = $7.00
```

If the actual weight had been 2 kg, the billable weight would be the 3 kg minimum, so the final total would be $4.00.

The app must show the estimated total and the final total side by side, with the difference.

The final payment amount cannot be confirmed until the actual weight is recorded.

## 5.3 Price Approval Rule

When the actual weight is recorded:

- If the **Final Total is at most 20% above the Estimated Total**, the order can go straight to `Processing`. The customer is notified of the final price.
- If the **Final Total is more than 20% above the Estimated Total**, the order moves to `Price Approval Pending`, and the customer must approve or decline:
  - **Approve:** the order moves to `Processing`.
  - **Decline:** the order is cancelled. The shop returns the laundry unwashed, and the customer pays only the delivery fee.
  - **No response within 24 hours:** the shop may phone the customer and record the decision. If it cannot reach them, it cancels the order under the same terms as a decline.

The 20% threshold is a platform setting.

## 5.4 Cancellation Rules

| Order status | Customer action | Result |
|---|---|---|
| Pending | Cancel | Cancelled immediately |
| Confirmed | Request cancellation | Shop approves (Cancelled) or declines (stays Confirmed) |
| Price Approval Pending | Decline price | Cancelled, laundry returned, delivery fee charged |
| Picked Up and later | — | Not allowed through the app |

The cancellation reason and history are always kept.

## 5.5 Shop Approval Rules

- New shops start as `PENDING`.
- The Super Admin reviews the shop information.
- `APPROVED` shops become visible to customers once they have an active service.
- `REJECTED` shops can edit their details and resubmit.
- `SUSPENDED` shops cannot accept new bookings (Section 5.1, rule 7).

---

# 6. Order Status Workflow

## 6.1 Statuses

| # | Status | Meaning |
|---|---|---|
| 1 | `PENDING` | The customer created the booking. |
| 2 | `CONFIRMED` | The shop accepted the booking and the pickup slot. |
| 3 | `CANCELLATION_REQUESTED` | The customer asked to cancel a confirmed order. |
| 4 | `PICKED_UP` | The shop has collected the laundry. |
| 5 | `PRICE_APPROVAL_PENDING` | The final price is more than 20% above the estimate and waits for the customer. |
| 6 | `PROCESSING` | The laundry is being washed, dried or ironed. |
| 7 | `READY_FOR_DELIVERY` | The laundry is ready and a delivery slot is set. |
| 8 | `OUT_FOR_DELIVERY` | The laundry is on its way. |
| 9 | `DELIVERED` | The customer received the laundry. |
| 10 | `COMPLETED` | Delivered and paid. |
| 11 | `REJECTED` | The shop rejected the booking. |
| 12 | `CANCELLED` | The order was cancelled. |

## 6.2 Allowed Transitions

The backend must reject any transition that is not in this table.

| From | To | Who | Condition |
|---|---|---|---|
| `PENDING` | `CONFIRMED` | Shop | — |
| `PENDING` | `REJECTED` | Shop | Reason required |
| `PENDING` | `CANCELLED` | Customer | Reason required |
| `CONFIRMED` | `CANCELLATION_REQUESTED` | Customer | Reason required |
| `CANCELLATION_REQUESTED` | `CANCELLED` | Shop | Approves the request |
| `CANCELLATION_REQUESTED` | `CONFIRMED` | Shop | Declines the request |
| `CONFIRMED` | `PICKED_UP` | Shop | — |
| `PICKED_UP` | `PROCESSING` | System | Weight recorded, final total at most 20% above the estimate |
| `PICKED_UP` | `PRICE_APPROVAL_PENDING` | System | Weight recorded, final total more than 20% above the estimate |
| `PRICE_APPROVAL_PENDING` | `PROCESSING` | Customer, or shop on the customer's behalf | Customer approved |
| `PRICE_APPROVAL_PENDING` | `CANCELLED` | Customer or shop | Declined or no response |
| `PROCESSING` | `READY_FOR_DELIVERY` | Shop | Delivery slot set |
| `READY_FOR_DELIVERY` | `OUT_FOR_DELIVERY` | Shop | — |
| `OUT_FOR_DELIVERY` | `DELIVERED` | Shop | — |
| `DELIVERED` | `COMPLETED` | System | Payment is `PAID` |

Notes:
- `REJECTED`, `CANCELLED` and `COMPLETED` are final. Nothing can move out of them.
- The weight can be corrected while the order is `PICKED_UP` or `PRICE_APPROVAL_PENDING`. Correcting it recalculates the final price and re-applies the approval rule.
- Marking the payment `PAID` on a `DELIVERED` order completes it automatically.

The mobile app shows this progress as a timeline.

---

# 7. Main Workflows

## 7.1 Customer Booking

1. The customer opens WashMate and logs in.
2. The customer selects or adds an address.
3. The app lists nearby approved shops.
4. The customer selects a shop and views its services and prices.
5. The customer selects a service and enters the estimated weight.
6. The customer selects a pickup date and time slot.
7. The customer selects the pickup and delivery addresses.
8. The customer reviews the estimated price breakdown.
9. The customer confirms the booking.
10. The system creates the order (`PENDING`) and a payment record (`PENDING`).
11. The shop is notified.

## 7.2 Shop Order Handling

1. A shop user logs in to the dashboard.
2. They see the new order and confirm or reject it.
3. Staff collect the laundry at the pickup slot and mark it `PICKED_UP`.
4. Staff weigh the laundry and record the actual weight.
5. The system calculates the final price and applies the price approval rule.
6. Staff process the laundry (`PROCESSING`).
7. Staff set a delivery slot (`READY_FOR_DELIVERY`).
8. Staff deliver the laundry (`OUT_FOR_DELIVERY`, then `DELIVERED`).
9. Staff collect the cash and mark the payment `PAID`.
10. The order becomes `COMPLETED`.

## 7.3 Shop Registration

1. The owner registers on the web dashboard (FR-07).
2. The shop is `PENDING`. The owner sets up services and opening hours.
3. The Super Admin reviews and approves or rejects it.
4. If approved, the shop is listed once it has an active service.
5. If rejected, the owner fixes the details and resubmits.

## 7.4 Super Admin

1. The Super Admin logs in.
2. They view the platform dashboard.
3. They review pending shop registrations.
4. They approve or reject them, giving a reason for rejections.
5. They monitor shops and orders.
6. They suspend or reactivate shops and users when needed.
7. They review platform statistics.

---

# 8. Non-Functional Requirements

## 8.1 Performance
- 95% of API requests respond in under **500 ms** with up to 100 concurrent users.
- The shop list loads in under **2 seconds** on a 4G connection.
- Lists are paginated, with 20 items per page by default.
- Images are resized to at most 1200 px wide and compressed on upload.
- Database indexes cover every foreign key and the columns used for filtering (shop status, order status, `created_at`).

## 8.2 Security
- Passwords are hashed with bcrypt or Argon2.
- Authentication uses a **JWT access token (15 minutes)** and a **refresh token (30 days)**. Refresh tokens are stored hashed and revoked on logout.
- Every endpoint checks the user's role, and for shop endpoints, shop membership (Section 3.5).
- The backend validates all input.
- Login and password reset are rate-limited, for example 5 attempts per minute per IP and account.
- Production runs over HTTPS only.
- API responses never include password hashes or tokens, and never include other users' data.

## 8.3 Usability
- The interface is simple enough for non-technical users.
- The current order status and price are visible on the order screen without scrolling.
- Error messages say what went wrong and what to do next.
- The app supports **English and Khmer**. All text is in translation files from the start, even if Khmer is completed later.

## 8.4 Reliability
- Orders are not duplicated (FR-28).
- Status changes, weight recording and payment updates happen in database transactions.
- Every status change is stored in `order_status_history`.
- The app shows a clear message when offline and lets the user retry.

## 8.5 Data and Time
- All times are stored in **UTC** and displayed in **Asia/Phnom_Penh** (UTC+7).
- Images are stored in file storage (local disk in development, object storage in production). The database stores only the URL. Accepted formats are JPG, PNG and WebP, up to 5 MB.

## 8.6 Maintainability
- The project structure is modular.
- UI, business logic and API calls are kept separate.
- Naming conventions are consistent.
- Git is used for version control.
- The API is documented with OpenAPI (FastAPI generates it automatically).
- The database schema is managed with migrations (Alembic).

---

# 9. Database Design

Database: **MySQL 8**.

Conventions:
- Every table has `id BIGINT PK AUTO_INCREMENT`.
- Most tables have `created_at` and `updated_at` (`DATETIME`, UTC).
- Statuses are `VARCHAR` values checked against an enum in the application.

## 9.1 Tables

### 1. users

| Field | Type | Notes |
|---|---|---|
| id | BIGINT PK | |
| name | VARCHAR(100) | |
| email | VARCHAR(150) NULL | **Unique** when not null |
| phone | VARCHAR(20) | **Unique** |
| password_hash | VARCHAR(255) | |
| role | VARCHAR(30) | `CUSTOMER`, `SHOP_OWNER`, `SHOP_STAFF`, `SUPER_ADMIN` |
| status | VARCHAR(30) | `ACTIVE`, `SUSPENDED` |
| created_at / updated_at | DATETIME | |

### 2. refresh_tokens

| Field | Type | Notes |
|---|---|---|
| id | BIGINT PK | |
| user_id | BIGINT FK → users | |
| token_hash | VARCHAR(255) | **Unique** |
| expires_at | DATETIME | |
| revoked_at | DATETIME NULL | |
| created_at | DATETIME | |

### 3. password_reset_tokens

| Field | Type | Notes |
|---|---|---|
| id | BIGINT PK | |
| user_id | BIGINT FK → users | |
| code_hash | VARCHAR(255) | |
| expires_at | DATETIME | 15 minutes after creation |
| used_at | DATETIME NULL | |
| created_at | DATETIME | |

### 4. shops

| Field | Type | Notes |
|---|---|---|
| id | BIGINT PK | |
| owner_id | BIGINT FK → users | **Unique** (one shop per owner in the MVP) |
| name | VARCHAR(150) | |
| description | TEXT NULL | |
| phone | VARCHAR(20) | |
| email | VARCHAR(150) NULL | |
| address | TEXT | |
| latitude | DECIMAL(10,7) | |
| longitude | DECIMAL(10,7) | |
| image_url | VARCHAR(500) NULL | |
| document_url | VARCHAR(500) NULL | Business document, visible to the Super Admin only |
| service_radius_km | DECIMAL(5,2) | Default 5.00 |
| delivery_fee | DECIMAL(10,2) | Default 0.00 |
| min_weight_kg | DECIMAL(8,2) | Default 0.00 |
| avg_rating | DECIMAL(3,2) | Default 0.00; updated when reviews change |
| review_count | INT | Default 0 |
| status | VARCHAR(30) | `PENDING`, `APPROVED`, `REJECTED`, `SUSPENDED` |
| status_reason | TEXT NULL | Reason for rejection or suspension |
| created_at / updated_at | DATETIME | |

### 5. shop_members

| Field | Type | Notes |
|---|---|---|
| id | BIGINT PK | |
| shop_id | BIGINT FK → shops | |
| user_id | BIGINT FK → users | |
| member_role | VARCHAR(30) | `OWNER`, `STAFF` |
| created_at | DATETIME | |

Unique key: (`shop_id`, `user_id`). The owner also has a row here with `member_role = OWNER`.

### 6. shop_opening_hours

| Field | Type | Notes |
|---|---|---|
| id | BIGINT PK | |
| shop_id | BIGINT FK → shops | |
| day_of_week | TINYINT | 0 = Monday … 6 = Sunday |
| open_time | TIME NULL | |
| close_time | TIME NULL | |
| is_closed | BOOLEAN | |

Unique key: (`shop_id`, `day_of_week`).

### 7. addresses

| Field | Type | Notes |
|---|---|---|
| id | BIGINT PK | |
| user_id | BIGINT FK → users | |
| label | VARCHAR(50) | Home, Work, etc. |
| address_detail | TEXT | |
| latitude | DECIMAL(10,7) | |
| longitude | DECIMAL(10,7) | |
| is_default | BOOLEAN | |
| created_at / updated_at | DATETIME | |

### 8. services

| Field | Type | Notes |
|---|---|---|
| id | BIGINT PK | |
| shop_id | BIGINT FK → shops | |
| name | VARCHAR(100) | |
| description | TEXT NULL | |
| price_per_kg | DECIMAL(10,2) | |
| is_active | BOOLEAN | |
| created_at / updated_at | DATETIME | |

### 9. orders

| Field | Type | Notes |
|---|---|---|
| id | BIGINT PK | |
| order_number | VARCHAR(30) | **Unique** |
| idempotency_key | VARCHAR(64) | Unique together with `customer_id` |
| customer_id | BIGINT FK → users | |
| shop_id | BIGINT FK → shops | |
| service_id | BIGINT FK → services | |
| service_name | VARCHAR(100) | Copied at booking |
| price_per_kg | DECIMAL(10,2) | Copied at booking |
| min_weight_kg | DECIMAL(8,2) | Copied at booking |
| delivery_fee | DECIMAL(10,2) | Copied at booking |
| pickup_address | TEXT | Copied at booking |
| pickup_latitude / pickup_longitude | DECIMAL(10,7) | Copied at booking |
| delivery_address | TEXT | Copied at booking |
| delivery_latitude / delivery_longitude | DECIMAL(10,7) | Copied at booking |
| estimated_weight | DECIMAL(8,2) | |
| actual_weight | DECIMAL(8,2) NULL | |
| estimated_total | DECIMAL(10,2) | |
| final_total | DECIMAL(10,2) NULL | |
| pickup_slot_start / pickup_slot_end | DATETIME | |
| delivery_slot_start / delivery_slot_end | DATETIME NULL | Set by the shop |
| status | VARCHAR(40) | See Section 6 |
| reject_reason | TEXT NULL | |
| cancel_reason | TEXT NULL | |
| cancelled_by | BIGINT FK → users NULL | |
| notes | TEXT NULL | Customer instructions |
| created_at / updated_at | DATETIME | |

Indexes: (`shop_id`, `status`), (`customer_id`, `created_at`).

### 10. order_status_history

| Field | Type | Notes |
|---|---|---|
| id | BIGINT PK | |
| order_id | BIGINT FK → orders | |
| from_status | VARCHAR(40) NULL | |
| to_status | VARCHAR(40) | |
| changed_by | BIGINT FK → users NULL | NULL when the system makes the change |
| note | TEXT NULL | |
| created_at | DATETIME | |

### 11. payments

| Field | Type | Notes |
|---|---|---|
| id | BIGINT PK | |
| order_id | BIGINT FK → orders | **Unique** (one payment per order in the MVP) |
| amount | DECIMAL(10,2) | Estimated total at first, final total once weighed |
| payment_method | VARCHAR(30) | `COD` |
| payment_status | VARCHAR(30) | `PENDING`, `PAID`, `CANCELLED`, `REFUNDED` |
| paid_at | DATETIME NULL | |
| recorded_by | BIGINT FK → users NULL | |
| created_at / updated_at | DATETIME | |

### 12. reviews

| Field | Type | Notes |
|---|---|---|
| id | BIGINT PK | |
| order_id | BIGINT FK → orders | **Unique** (one review per order) |
| customer_id | BIGINT FK → users | |
| shop_id | BIGINT FK → shops | |
| rating | TINYINT | 1–5 |
| comment | VARCHAR(500) NULL | |
| is_hidden | BOOLEAN | Default false |
| created_at / updated_at | DATETIME | |

### 13. notifications

| Field | Type | Notes |
|---|---|---|
| id | BIGINT PK | |
| user_id | BIGINT FK → users | Recipient |
| type | VARCHAR(50) | For example `ORDER_CONFIRMED`, `PRICE_APPROVAL_NEEDED` |
| title | VARCHAR(150) | |
| message | TEXT | |
| order_id | BIGINT FK → orders NULL | Opens this order when tapped |
| shop_id | BIGINT FK → shops NULL | |
| is_read | BOOLEAN | |
| created_at | DATETIME | |

Index: (`user_id`, `is_read`, `created_at`).

### 14. platform_settings

| Field | Type | Notes |
|---|---|---|
| key | VARCHAR(100) PK | For example `price_approval_threshold_pct` |
| value | VARCHAR(255) | For example `20` |
| updated_at | DATETIME | |

## 9.2 Relationships

- In the MVP, one owner has one shop (`shops.owner_id` is unique).
- One shop has many members (owner and staff) through `shop_members`.
- One shop has many services and up to 7 opening-hours rows.
- One customer has many addresses, orders and reviews.
- One shop receives many orders.
- One service is used in many orders.
- One order has one payment, many status history rows, and at most one review.
- One user has many notifications and refresh tokens.

Orders copy the service name, prices, fees and addresses at booking time (FR-27). Editing a shop, service or address never changes past orders. Services and addresses used by orders are kept, not deleted: services are deactivated, and deleting an address only hides it from the customer.

---

# 10. System Architecture

```
Customer Mobile App (Flutter)          Web Dashboard (React + TypeScript)
            |                                  |
            |        REST API over HTTPS       |
            +---------------+------------------+
                            |
                  Backend API (FastAPI)
                  - Auth and role checks
                  - Shop membership checks
                  - Business rules and transitions
                            |
                +-----------+-----------+
                |                       |
          MySQL Database          File Storage
                                (shop images, documents)
```

## Technology Stack

| Layer | Technology |
|---|---|
| Customer mobile app | Flutter / Dart |
| Web dashboard | React + TypeScript |
| Backend | Python FastAPI |
| ORM and migrations | SQLAlchemy + Alembic |
| Database | MySQL 8 |
| API communication | REST (Dio in Flutter) |
| Authentication | JWT access token + refresh token |
| Mobile state management | Provider |
| Mobile local storage | flutter_secure_storage for tokens; SharedPreferences for settings |
| Maps | Google Maps (address pin and shop location) |
| UI/UX design | Figma |
| Version control | Git / GitHub |

Tokens are stored in secure storage, not SharedPreferences, because SharedPreferences is not encrypted.

---

# 11. API Requirements

Base path: `/api`.

All list endpoints support `page` and `page_size`. All endpoints check the user's role, and shop endpoints also check shop membership.

## Authentication
- `POST /auth/register` — customer registration
- `POST /auth/register-shop` — shop owner and shop registration
- `POST /auth/login`
- `POST /auth/refresh`
- `POST /auth/logout` — revokes the refresh token
- `POST /auth/password/forgot`
- `POST /auth/password/reset`
- `GET /auth/me`

## Profile and Addresses (Customer)
- `PATCH /me`
- `GET /me/addresses`
- `POST /me/addresses`
- `PUT /me/addresses/{id}`
- `DELETE /me/addresses/{id}`

## Shops (Public, for customers)
- `GET /shops?q=&lat=&lng=&sort=distance|price|rating&min_rating=`
- `GET /shops/{id}`
- `GET /shops/{id}/services` — active services only
- `GET /shops/{id}/reviews`
- `GET /shops/{id}/pickup-slots?date=`

## My Shop (Shop Owner and Staff)
- `GET /my-shop`
- `PUT /my-shop` — owner only
- `PUT /my-shop/opening-hours` — owner only
- `POST /my-shop/resubmit` — owner only, when the shop is rejected
- `GET /my-shop/services`
- `POST /my-shop/services` — owner only
- `PUT /my-shop/services/{id}` — owner only
- `PATCH /my-shop/services/{id}/active` — owner only
- `GET /my-shop/staff` — owner only
- `POST /my-shop/staff` — owner only
- `DELETE /my-shop/staff/{user_id}` — owner only
- `GET /my-shop/orders?status=&from=&to=`
- `GET /my-shop/reports?from=&to=` — owner only

## Orders
- `POST /orders` — customer; requires the `Idempotency-Key` header
- `GET /orders` — the customer's own orders
- `GET /orders/{id}` — the customer who owns it, or a member of its shop
- `GET /orders/{id}/history`
- `PATCH /orders/{id}/status` — shop; validated against Section 6.2
- `PATCH /orders/{id}/weight` — shop
- `PATCH /orders/{id}/delivery-slot` — shop
- `POST /orders/{id}/cancel` — customer, when the order is `PENDING`
- `POST /orders/{id}/cancellation-request` — customer, when the order is `CONFIRMED`
- `POST /orders/{id}/cancellation-request/decision` — shop; approve or decline
- `POST /orders/{id}/price-approval` — customer, or shop on the customer's behalf; approve or decline

## Payments
- `GET /orders/{id}/payment`
- `PATCH /payments/{id}/status` — shop

## Reviews
- `POST /orders/{id}/review` — customer, when the order is `COMPLETED`

## Notifications
- `GET /notifications?unread=`
- `PATCH /notifications/{id}/read`
- `PATCH /notifications/read-all`

## Admin (Super Admin)
- `GET /admin/dashboard`
- `GET /admin/shops?status=`
- `GET /admin/shops/{id}`
- `PATCH /admin/shops/{id}/status` — approve, reject, suspend or reactivate, with a reason
- `GET /admin/users?role=&status=`
- `PATCH /admin/users/{id}/status` — suspend or reactivate
- `GET /admin/orders?shop_id=&status=`
- `PATCH /admin/reviews/{id}/hidden`

## Error Format

All errors use one format:

```json
{ "error": { "code": "INVALID_TRANSITION", "message": "Order cannot move from PENDING to DELIVERED." } }
```

---

# 12. MVP (Minimum Viable Product)

## Customer Mobile App
- [ ] Registration, login, logout and password reset.
- [ ] Profile and address management.
- [ ] View, search and filter shops.
- [ ] View shop details, services, prices and reviews.
- [ ] Create a booking with a pickup slot.
- [ ] View the estimated price breakdown.
- [ ] View order status timeline.
- [ ] Approve or decline a price increase.
- [ ] Cancel or request cancellation.
- [ ] View order history and final price.
- [ ] In-app notifications.
- [ ] Submit a review.

## Shop Dashboard
- [ ] Shop registration and approval status.
- [ ] Owner and staff login.
- [ ] Manage shop profile, opening hours, radius, fee and minimum weight.
- [ ] Manage services and prices.
- [ ] Manage staff.
- [ ] View, confirm and reject orders.
- [ ] Handle cancellation requests.
- [ ] Record actual weight and see the final price.
- [ ] Update order status and delivery slot.
- [ ] Mark payments as paid.
- [ ] In-app notifications.
- [ ] Basic reports.

## Super Admin Dashboard
- [ ] Super Admin login.
- [ ] Platform statistics.
- [ ] Approve, reject, suspend and reactivate shops.
- [ ] Suspend and reactivate users.
- [ ] View all orders.
- [ ] Hide reviews.

## MVP Exclusions
Everything in Section 2.2, including online payments, GPS tracking, a driver app, push notifications and multiple services per order.

---

# 13. Development Roadmap

8 weeks. Each week builds one complete feature across the backend, the dashboard and the mobile app (a vertical slice), so integration happens every week instead of only at the end.

## Week 1 – Design and Contract
- Finalize requirements (this document).
- Create use case diagrams and the ERD.
- Create Figma wireframes for the mobile app and dashboard.
- Write the API contract (OpenAPI) for all MVP endpoints.
- Set up the GitHub repository, project structure and MySQL database.

**Deliverable:** Approved designs, ERD and API contract.

## Week 2 – Foundation and Authorization
- FastAPI project, database models and Alembic migrations.
- Registration, login, refresh, logout and password reset.
- Role checks and shop membership checks.
- Super Admin seed script.
- Flutter project: folder structure, navigation, translation files, login and registration screens connected to the API.
- React project: login and role-based layout.

**Deliverable:** All roles can log in. Data isolation is enforced from the start.

## Week 3 – Shops and Services
- Shop registration, approval and resubmission.
- Shop profile, opening hours, services, staff.
- Image upload.
- Super Admin shop approval screens.
- Mobile: shop list, search, filter, shop details.

**Deliverable:** Approved shops with services are visible in the app.

## Week 4 – Booking
- Address management (API and mobile).
- Pickup slot generation.
- Price calculation and the booking API with idempotency.
- Mobile: booking form, price breakdown, confirmation screen.
- Dashboard: incoming orders, confirm or reject.

**Deliverable:** Customers can book, and shops can confirm or reject.

## Week 5 – Order Processing
- Status transition rules (Section 6.2).
- Weight recording, final price and price approval.
- Delivery slots.
- Mobile: order timeline, order history, price approval screen.
- Dashboard: order detail and status updates.

**Deliverable:** An order can go from booking to delivery.

## Week 6 – Payments, Cancellation, Notifications and Reviews
- COD payment records and automatic completion.
- Cancellation and cancellation requests.
- In-app notifications on the mobile app and dashboard.
- Reviews and rating summary.

**Deliverable:** The complete order lifecycle works.

## Week 7 – Admin and Reports
- Super Admin dashboard, user suspension, all-orders view, hiding reviews.
- Shop reports.
- UI polish and Khmer translation.

**Deliverable:** All MVP features are done.

## Week 8 – Testing and Deployment
- Run the test cases in Section 14.
- Fix bugs.
- Deploy the backend, database and dashboard.
- Build the Android APK.
- Write the deployment guide and user documentation.

**Deliverable:** WashMate MVP.

---

# 14. Testing Requirements

| # | Test Case | Expected Result |
|---|---|---|
| 1 | Customer registers with a new phone number | Account created |
| 2 | Customer registers with a phone number that is already used | Error, no account created |
| 3 | Customer logs in | Home screen displayed |
| 4 | Suspended user logs in | Login refused |
| 5 | Customer views shops | Only approved shops with an active service, within range |
| 6 | Customer books laundry | Order `PENDING`, payment `PENDING`, shop notified |
| 7 | Booking sent twice with the same Idempotency-Key | Only one order created |
| 8 | Shop changes a service price after a booking | The existing order keeps the old price |
| 9 | Shop confirms a booking | Status `CONFIRMED`, customer notified |
| 10 | Shop rejects without a reason | Request refused |
| 11 | Shop records weight 6 kg (estimate 5 kg, $1/kg, fee $1) | Final total $7.00, status `PROCESSING` |
| 12 | Shop records weight 8 kg (estimate 5 kg, $1/kg, fee $1) | Final total $9.00 (+50%), status `PRICE_APPROVAL_PENDING` |
| 13 | Actual weight 2 kg with a 3 kg minimum ($1/kg, fee $1) | Final total $4.00 |
| 14 | Customer declines the price increase | Status `CANCELLED`, payment amount equals the delivery fee |
| 15 | Shop tries to move an order from `PENDING` to `DELIVERED` | `INVALID_TRANSITION` error |
| 16 | Customer cancels a `PENDING` order | Status `CANCELLED` with reason |
| 17 | Customer tries to cancel a `PICKED_UP` order | Request refused |
| 18 | Shop marks a `DELIVERED` order as paid | Status `COMPLETED` |
| 19 | Shop A user opens Shop B's order | 403 or 404 |
| 20 | Shop staff tries to edit prices | 403 |
| 21 | Customer opens another customer's order | 403 or 404 |
| 22 | Super Admin approves a shop | Shop becomes visible once it has a service |
| 23 | Super Admin suspends a shop with an order in progress | No new bookings; the existing order can still be completed |
| 24 | Customer reviews a completed order | Review saved, shop average updated |
| 25 | Customer reviews the same order again | Request refused |
| 26 | Customer logs out, then uses the old refresh token | Request refused |

Price calculation, the transition table and the authorization checks must have automated backend tests.

---

# 15. Future Improvements

1. Online payments through Cambodian providers, for example ABA PayWay or KHQR/Bakong.
2. Delivery driver application.
3. Real-time driver location tracking.
4. Push notifications.
5. Discount codes and promotions.
6. Shop subscription or commission management.
7. Distance-based delivery fees.
8. Multiple services in one order.
9. Advanced business analytics.
10. Customer loyalty and rewards.
11. KHR pricing and display.
12. SMS one-time codes for login and password reset.

---

# 16. Success Criteria

The MVP is successful when:

- Customers can register and browse multiple approved shops near them.
- Customers can create bookings with a pickup slot and a clear estimated price.
- Shops receive and manage only their own orders.
- Shops record the actual weight, and the system calculates the final price correctly, including the minimum weight, delivery fee and price approval rule.
- Customers can track every order on a timeline.
- Invalid status changes are refused by the backend.
- The Super Admin can approve, suspend and manage shops and users.
- All test cases in Section 14 pass, including the authorization tests.

---

# 17. Decisions to Confirm

This revision chose a default for each question below. Change any of them before Week 1 ends.

| # | Question | Default in this document |
|---|---|---|
| 1 | Currency | USD only. KHR is a future improvement. |
| 2 | Login identifier | Phone number or email. |
| 3 | Who collects and delivers the laundry | The shop's own staff. No driver app. |
| 4 | Delivery fee model | Flat fee per shop, covering pickup and delivery. |
| 5 | Price approval threshold | 20% above the estimate. |
| 6 | What happens when a customer declines the price | Laundry returned unwashed; customer pays the delivery fee. |
| 7 | Shops per owner | One. |
| 8 | Pickup slots | 2-hour windows within opening hours, up to 7 days ahead, no capacity limit. |
| 9 | Password reset channel | Email one-time code. SMS later. |
| 10 | Review window | 30 days after completion. |
| 11 | Map provider | Google Maps. |

---

# 18. Conclusion

WashMate connects customers with multiple laundry shops through one platform, so laundry booking is simpler and more transparent.

The project covers practical software engineering topics: mobile development, REST API design, relational databases, authentication, role-based authorization, multi-tenant data isolation, a state machine for orders, and business rules for pricing.

Development delivers a working MVP first, one complete feature per week, before adding the improvements in Section 15.

**End of Document**
