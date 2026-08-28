import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));

import {
  buildCredentialsTextEmail,
  buildCredentialsHtmlEmail,
} from "./email";

describe("Staff Credentials Email Service", () => {
  describe("Plaintext Email Builder", () => {
    it("generates correct credentials text email for an Owner", () => {
      const text = buildCredentialsTextEmail({
        orgId: "org-123",
        orgName: "Sunrise Stays",
        recipientName: "Vikram Malhotra",
        recipientEmail: "vikram@pg.com",
        password: "TempPassword123!",
        role: "org_owner",
        roleTitle: "Owner",
        loginUrl: "http://localhost:3000/login",
      });

      expect(text).toContain("Hello Vikram Malhotra,");
      expect(text).toContain("You have been added as Owner for Sunrise Stays.");
      expect(text).toContain("• Portal URL: http://localhost:3000/login");
      expect(text).toContain("• Login Email: vikram@pg.com");
      expect(text).toContain("• Temporary Password: TempPassword123!");
      expect(text).not.toContain("Assigned Property:");
    });

    it("generates correct credentials text email for a Co-Owner", () => {
      const text = buildCredentialsTextEmail({
        orgId: "org-123",
        orgName: "Sunrise Stays",
        recipientName: "Ananya Sharma",
        recipientEmail: "ananya@pg.com",
        password: "SecureCoOwnerPass#99",
        role: "org_owner",
        roleTitle: "Co-Owner",
        loginUrl: "https://pgapp.io/login",
      });

      expect(text).toContain("Hello Ananya Sharma,");
      expect(text).toContain("You have been added as Co-Owner for Sunrise Stays.");
      expect(text).toContain("• Portal URL: https://pgapp.io/login");
      expect(text).toContain("• Login Email: ananya@pg.com");
      expect(text).toContain("• Temporary Password: SecureCoOwnerPass#99");
    });

    it("generates correct credentials text email for a Property Manager with assigned property", () => {
      const text = buildCredentialsTextEmail({
        orgId: "org-123",
        orgName: "Sunrise Stays",
        recipientName: "Ramesh Verma",
        recipientEmail: "ramesh@pg.com",
        password: "ManagerPass$2026",
        role: "property_manager",
        roleTitle: "Property Manager",
        propertyName: "Sunrise Heights (Sector 62)",
        loginUrl: "https://pgapp.io/login",
      });

      expect(text).toContain("Hello Ramesh Verma,");
      expect(text).toContain("You have been added as Property Manager for Sunrise Stays.");
      expect(text).toContain("• Login Email: ramesh@pg.com");
      expect(text).toContain("• Temporary Password: ManagerPass$2026");
      expect(text).toContain("• Assigned Property: Sunrise Heights (Sector 62)");
    });
  });

  describe("HTML Email Builder", () => {
    it("generates responsive HTML email with correct styling and role badges", () => {
      const html = buildCredentialsHtmlEmail({
        orgId: "org-123",
        orgName: "Sunrise Stays",
        recipientName: "Vikram & Partners",
        recipientEmail: "vikram@pg.com",
        password: "TempPass<>&123",
        role: "org_owner",
        roleTitle: "Co-Owner",
        loginUrl: "https://pgapp.io/login",
        propertyName: "Main Campus",
      });

      expect(html).toContain("Sunrise Stays");
      expect(html).toContain("Co-Owner");
      expect(html).toContain("vikram@pg.com");
      expect(html).toContain("TempPass&lt;&gt;&amp;123"); // Escaped
      expect(html).toContain("Main Campus");
      expect(html).toContain("href=\"https://pgapp.io/login\"");
    });
  });
});
