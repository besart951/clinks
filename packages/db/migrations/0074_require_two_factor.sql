-- A tenant may require two-factor sign-in of everyone who works in it. The API then issues a member without a
-- second factor no token for this tenant until they have set one up (`SessionService`), so neither the API nor
-- PowerSync hands them its data.

ALTER TABLE tenants ADD COLUMN require_two_factor boolean NOT NULL DEFAULT false;
