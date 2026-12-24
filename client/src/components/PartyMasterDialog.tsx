import React, { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { 
  Plus, Edit2, Trash2, Phone, PhoneCall, Mail, Briefcase, MapPin, 
  Building2, Globe, ShieldCheck, Check, X, FileText, Users
} from "lucide-react";

export interface ClientAddress {
  id: string;
  label: string;
  address_type: "Billing" | "Delivery" | "Both";
  company_name?: string;
  address_line1: string;
  address_line2?: string;
  city: string;
  pincode: string;
  state: string;
  country: string;
  gstin?: string;
  pan?: string;
}

export interface ClientContact {
  id: string;
  salutation: string;
  name: string;
  designation?: string;
  mobile: string;
  phone?: string;
  email?: string;
  location_tag?: string;
}

export interface PartyMasterData {
  id?: string;
  party_name: string;
  pan_no: string;
  party_type: string;
  email: string;
  status: "Active" | "Inactive";
  website: string;
  nature_of_work: string;
  petty_cash_ledger?: boolean;
  addresses: ClientAddress[];
  contacts: ClientContact[];
}

interface PartyMasterDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialData?: Partial<PartyMasterData> | null;
  onSave: (data: PartyMasterData) => Promise<void> | void;
  mode?: "create" | "edit";
}

const INDIAN_STATES = [
  "Tamil Nadu",
  "Karnataka",
  "Andhra Pradesh",
  "Kerala",
  "Telangana",
  "Maharashtra",
  "Gujarat",
  "Delhi",
  "Uttar Pradesh",
  "West Bengal",
  "Rajasthan",
  "Madhya Pradesh",
  "Haryana",
  "Bihar",
  "Odisha",
  "Puducherry"
];

const DEFAULT_EMPTY_PARTY: PartyMasterData = {
  party_name: "",
  pan_no: "",
  party_type: "Client (Client)",
  email: "",
  status: "Active",
  website: "",
  nature_of_work: "",
  petty_cash_ledger: false,
  addresses: [],
  contacts: []
};

export function PartyMasterDialog({
  open,
  onOpenChange,
  initialData,
  onSave,
  mode = "create"
}: PartyMasterDialogProps) {
  const [formData, setFormData] = useState<PartyMasterData>(DEFAULT_EMPTY_PARTY);
  const [isSaving, setIsSaving] = useState(false);

  // Sub-dialog states for Address
  const [addressModalOpen, setAddressModalOpen] = useState(false);
  const [editingAddrIndex, setEditingAddrIndex] = useState<number | null>(null);
  const [addressForm, setAddressForm] = useState<ClientAddress>({
    id: "",
    label: "Billing",
    address_type: "Billing",
    company_name: "",
    address_line1: "",
    address_line2: "",
    city: "",
    pincode: "",
    state: "Tamil Nadu",
    country: "India",
    gstin: "",
    pan: ""
  });

  // Sub-dialog states for Contact
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [editingContactIndex, setEditingContactIndex] = useState<number | null>(null);
  const [contactForm, setContactForm] = useState<ClientContact>({
    id: "",
    salutation: "Mr.",
    name: "",
    designation: "",
    mobile: "",
    phone: "",
    email: "",
    location_tag: ""
  });

  useEffect(() => {
    if (open) {
      if (initialData) {
        setFormData({
          id: initialData.id || "",
          party_name: initialData.party_name || (initialData as any).company_name || (initialData as any).name || "",
          pan_no: initialData.pan_no || (initialData as any).pan || "",
          party_type: initialData.party_type || "Client (Client)",
          email: initialData.email || "",
          status: (initialData.status as any) || "Active",
          website: initialData.website || "",
          nature_of_work: initialData.nature_of_work || "",
          petty_cash_ledger: false,
          addresses: Array.isArray(initialData.addresses) ? initialData.addresses : (
            (initialData as any).address ? [{
              id: "addr-init-1",
              label: "Billing",
              address_type: "Billing",
              address_line1: (initialData as any).address,
              city: (initialData as any).city || "Chennai",
              pincode: (initialData as any).pincode || "600047",
              state: (initialData as any).state || "Tamil Nadu",
              country: "India",
              gstin: (initialData as any).gst || (initialData as any).gst_details || "",
              pan: initialData.pan_no || (initialData as any).pan || ""
            }] : []
          ),
          contacts: Array.isArray(initialData.contacts) ? initialData.contacts : (
            ((initialData as any).contact_person || (initialData as any).mobile) ? [{
              id: "cont-init-1",
              salutation: "Mr.",
              name: (initialData as any).contact_person || (initialData as any).contactPerson || "Contact Person",
              designation: "Manager",
              mobile: (initialData as any).mobile || (initialData as any).phone || "",
              phone: (initialData as any).alternate_mobile || "",
              email: initialData.email || "",
              location_tag: "Main Office"
            }] : []
          )
        });
      } else {
        setFormData(DEFAULT_EMPTY_PARTY);
      }
    }
  }, [open, initialData]);

  const handlePanChange = (pan: string) => {
    const uppercasePan = pan.toUpperCase();
    setFormData(prev => ({ ...prev, pan_no: uppercasePan }));
  };

  // Address Handlers
  const handleOpenAddAddress = () => {
    setEditingAddrIndex(null);
    setAddressForm({
      id: "addr-" + Date.now(),
      label: formData.addresses.length === 0 ? "Billing" : `Delivery ${formData.addresses.length}`,
      address_type: formData.addresses.length === 0 ? "Billing" : "Delivery",
      company_name: formData.party_name,
      address_line1: "",
      address_line2: "",
      city: "Chennai",
      pincode: "",
      state: "Tamil Nadu",
      country: "India",
      gstin: formData.addresses[0]?.gstin || "",
      pan: formData.pan_no || ""
    });
    setAddressModalOpen(true);
  };

  const handleOpenEditAddress = (idx: number) => {
    setEditingAddrIndex(idx);
    setAddressForm({ ...formData.addresses[idx] });
    setAddressModalOpen(true);
  };

  const handleDeleteAddress = (idx: number) => {
    setFormData(prev => ({
      ...prev,
      addresses: prev.addresses.filter((_, i) => i !== idx)
    }));
    toast.info("Address removed");
  };

  const handleSaveAddress = () => {
    if (!addressForm.address_line1.trim() && !addressForm.city.trim()) {
      toast.error("Please enter at least Address Line or City");
      return;
    }

    const resolvedAddress: ClientAddress = {
      ...addressForm,
      company_name: addressForm.company_name || formData.party_name,
      gstin: addressForm.gstin?.toUpperCase() || "",
      pan: addressForm.pan?.toUpperCase() || formData.pan_no || ""
    };

    if (editingAddrIndex !== null) {
      const updated = [...formData.addresses];
      updated[editingAddrIndex] = resolvedAddress;
      setFormData(prev => ({ ...prev, addresses: updated }));
      toast.success("Address updated");
    } else {
      setFormData(prev => ({ ...prev, addresses: [...prev.addresses, resolvedAddress] }));
      toast.success("Address added");
    }

    if (!formData.pan_no && resolvedAddress.pan) {
      setFormData(prev => ({ ...prev, pan_no: resolvedAddress.pan! }));
    }

    setAddressModalOpen(false);
  };

  // Contact Handlers
  const handleOpenAddContact = () => {
    setEditingContactIndex(null);
    setContactForm({
      id: "cont-" + Date.now(),
      salutation: "Mr.",
      name: "",
      designation: "",
      mobile: "",
      phone: "",
      email: "",
      location_tag: formData.addresses[0]?.label || "Main Office"
    });
    setContactModalOpen(true);
  };

  const handleOpenEditContact = (idx: number) => {
    setEditingContactIndex(idx);
    setContactForm({ ...formData.contacts[idx] });
    setContactModalOpen(true);
  };

  const handleDeleteContact = (idx: number) => {
    setFormData(prev => ({
      ...prev,
      contacts: prev.contacts.filter((_, i) => i !== idx)
    }));
    toast.info("Contact removed");
  };

  const handleSaveContact = () => {
    if (!contactForm.name.trim()) {
      toast.error("Please enter Contact Person Name");
      return;
    }

    const resolvedContact: ClientContact = {
      ...contactForm,
      name: contactForm.name.trim()
    };

    if (editingContactIndex !== null) {
      const updated = [...formData.contacts];
      updated[editingContactIndex] = resolvedContact;
      setFormData(prev => ({ ...prev, contacts: updated }));
      toast.success("Contact updated");
    } else {
      setFormData(prev => ({ ...prev, contacts: [...prev.contacts, resolvedContact] }));
      toast.success("Contact added");
    }

    setContactModalOpen(false);
  };

  // Master Save Handler
  const handleSaveMaster = async () => {
    if (!formData.party_name.trim()) {
      toast.error("Please enter Party Name");
      return;
    }

    try {
      setIsSaving(true);
      await onSave(formData);
      onOpenChange(false);
    } catch (err: any) {
      toast.error("Failed to save party details: " + (err.message || "Unknown error"));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col p-0 overflow-hidden bg-background border border-border shadow-xl rounded-sm">
          {/* Header */}
          <DialogHeader className="px-5 py-3 border-b border-border bg-card flex flex-row items-center justify-between">
            <DialogTitle className="text-xs font-bold text-foreground font-mono uppercase tracking-wider flex items-center gap-2">
              <Building2 className="h-4 w-4 text-primary" />
              <span>{mode === "edit" ? "Party Details · Edit Client Master" : "Party Details · New Client Master"}</span>
            </DialogTitle>
          </DialogHeader>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-4 md:p-5 space-y-4 text-xs">
            {/* 1. PARTY INFORMATION SECTION */}
            <div className="rounded-sm border border-border shadow-xs overflow-hidden bg-card">
              <div className="bg-primary text-primary-foreground px-4 py-2 flex items-center justify-between font-bold text-xs uppercase tracking-[0.15em] font-mono">
                <div className="flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5" />
                  <span>Party Information</span>
                </div>
              </div>
              <div className="p-4 space-y-3">
                {/* Row 1: Party Name & PAN */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-foreground">
                      Party Name *
                    </Label>
                    <Input
                      className="h-8 bg-background text-xs"
                      value={formData.party_name}
                      onChange={e => setFormData({ ...formData, party_name: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-foreground">
                      Pan No
                    </Label>
                    <Input
                      className="h-8 bg-background font-mono text-xs uppercase"
                      maxLength={10}
                      value={formData.pan_no}
                      onChange={e => handlePanChange(e.target.value)}
                    />
                  </div>
                </div>

                {/* Row 2: Party Type & E-Mail */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-foreground">
                      Party Type
                    </Label>
                    <Select
                      value={formData.party_type}
                      onValueChange={val => setFormData({ ...formData, party_type: val })}
                    >
                      <SelectTrigger className="h-8 bg-background text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Client (Client)">Client (Client)</SelectItem>
                        <SelectItem value="Client">Client</SelectItem>
                        <SelectItem value="Customer">Customer</SelectItem>
                        <SelectItem value="Subcontractor">Subcontractor</SelectItem>
                        <SelectItem value="Supplier">Supplier</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-foreground">
                      E-Mail
                    </Label>
                    <Input
                      type="email"
                      className="h-8 bg-background text-xs"
                      value={formData.email}
                      onChange={e => setFormData({ ...formData, email: e.target.value })}
                    />
                  </div>
                </div>

                {/* Row 3: Status & Website */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-foreground">
                      Status
                    </Label>
                    <Select
                      value={formData.status}
                      onValueChange={(val: "Active" | "Inactive") => setFormData({ ...formData, status: val })}
                    >
                      <SelectTrigger className="h-8 bg-background text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Active">Active</SelectItem>
                        <SelectItem value="Inactive">Inactive</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-foreground">
                      Website
                    </Label>
                    <Input
                      className="h-8 bg-background text-xs"
                      value={formData.website}
                      onChange={e => setFormData({ ...formData, website: e.target.value })}
                    />
                  </div>
                </div>

                {/* Row 4: Nature of Work */}
                <div className="grid grid-cols-1 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-foreground">
                      Nature of Work (Labour)
                    </Label>
                    <Input
                      className="h-8 bg-background text-xs"
                      value={formData.nature_of_work}
                      onChange={e => setFormData({ ...formData, nature_of_work: e.target.value })}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* 2. ADDRESS INFORMATION SECTION */}
            <div className="rounded-sm border border-border shadow-xs overflow-hidden bg-card">
              <div className="bg-primary text-primary-foreground px-4 py-2 flex items-center justify-between font-bold text-xs uppercase tracking-[0.15em] font-mono">
                <div className="flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5" />
                  <span>Address Information</span>
                  {formData.addresses.length > 0 && (
                    <Badge className="bg-primary-foreground/20 text-primary-foreground text-[10px] font-mono border-0 ml-1">
                      {formData.addresses.length} Location{formData.addresses.length > 1 ? "s" : ""}
                    </Badge>
                  )}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-6 text-[11px] bg-primary-foreground/15 hover:bg-primary-foreground/25 text-primary-foreground border-primary-foreground/30 gap-1 rounded-xs px-2"
                  onClick={handleOpenAddAddress}
                >
                  <Plus className="h-3 w-3" /> Add Address
                </Button>
              </div>
              <div className="p-3.5">
                {formData.addresses.length === 0 ? (
                  <div className="text-center py-6 border border-dashed border-border rounded-sm bg-muted/20">
                    <MapPin className="h-5 w-5 mx-auto text-muted-foreground/60 mb-1" />
                    <p className="text-xs text-muted-foreground font-medium">No addresses configured</p>
                    <p className="text-[11px] text-muted-foreground/80 mt-0.5">Click the <strong className="text-primary">+ Add Address</strong> button above to configure billing and delivery locations.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {formData.addresses.map((addr, idx) => (
                      <div
                        key={addr.id || idx}
                        className="border border-border rounded-sm p-3 bg-background shadow-xs hover:border-primary/50 transition-all flex flex-col justify-between space-y-2 text-xs"
                      >
                        <div className="space-y-1 leading-tight">
                          <div className="flex items-center justify-between border-b border-border pb-1.5 mb-1.5">
                            <button
                              type="button"
                              className="font-bold text-primary hover:underline text-left truncate flex-1 text-xs font-mono"
                              onClick={() => handleOpenEditAddress(idx)}
                            >
                              {addr.label || (addr.address_type === "Billing" ? "Billing" : `Delivery ${idx}`)}
                            </button>
                            <div className="flex items-center gap-1 shrink-0 ml-1">
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                className="h-5 w-5 text-muted-foreground hover:text-primary"
                                onClick={() => handleOpenEditAddress(idx)}
                              >
                                <Edit2 className="h-3 w-3" />
                              </Button>
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                className="h-5 w-5 text-muted-foreground hover:text-destructive"
                                onClick={() => handleDeleteAddress(idx)}
                              >
                                <Trash2 className="h-3 w-3" />
                              </Button>
                            </div>
                          </div>

                          <div className="font-semibold text-foreground line-clamp-1 text-xs">
                            {addr.company_name || formData.party_name || "—"}
                          </div>
                          {addr.address_line1 && <div className="text-muted-foreground text-[11px]">{addr.address_line1}</div>}
                          {addr.address_line2 && <div className="text-muted-foreground text-[11px]">{addr.address_line2}</div>}
                          {addr.city && <div className="text-muted-foreground text-[11px]">{addr.city}</div>}
                          {addr.pincode && <div className="text-muted-foreground font-mono text-[11px]">{addr.pincode}</div>}
                          {addr.state && <div className="text-muted-foreground text-[11px]">{addr.state}</div>}
                          <div className="text-muted-foreground text-[11px]">{addr.country || "India"}</div>
                        </div>

                        <div className="pt-2 border-t border-dashed border-border space-y-0.5 font-mono text-[11px]">
                          {addr.gstin && (
                            <div className="text-primary font-semibold">
                              GST: {addr.gstin}
                            </div>
                          )}
                          {addr.pan && (
                            <div className="text-muted-foreground">
                              PAN: {addr.pan}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* 3. CONTACT INFORMATION SECTION */}
            <div className="rounded-sm border border-border shadow-xs overflow-hidden bg-card">
              <div className="bg-primary text-primary-foreground px-4 py-2 flex items-center justify-between font-bold text-xs uppercase tracking-[0.15em] font-mono">
                <div className="flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5" />
                  <span>Contact Information</span>
                  {formData.contacts.length > 0 && (
                    <Badge className="bg-primary-foreground/20 text-primary-foreground text-[10px] font-mono border-0 ml-1">
                      {formData.contacts.length} Contact{formData.contacts.length > 1 ? "s" : ""}
                    </Badge>
                  )}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-6 text-[11px] bg-primary-foreground/15 hover:bg-primary-foreground/25 text-primary-foreground border-primary-foreground/30 gap-1 rounded-xs px-2"
                  onClick={handleOpenAddContact}
                >
                  <Plus className="h-3 w-3" /> Add Contact
                </Button>
              </div>
              <div className="p-3.5">
                {formData.contacts.length === 0 ? (
                  <div className="text-center py-6 border border-dashed border-border rounded-sm bg-muted/20">
                    <Phone className="h-5 w-5 mx-auto text-muted-foreground/60 mb-1" />
                    <p className="text-xs text-muted-foreground font-medium">No contact persons configured</p>
                    <p className="text-[11px] text-muted-foreground/80 mt-0.5">Click the <strong className="text-primary">+ Add Contact</strong> button above to add location-specific coordinators or engineers.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {formData.contacts.map((cont, idx) => (
                      <div
                        key={cont.id || idx}
                        className="border border-border rounded-sm p-3 bg-background shadow-xs hover:border-primary/50 transition-all flex flex-col justify-between space-y-2 text-xs"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between border-b border-border pb-1.5">
                            <button
                              type="button"
                              className="font-bold text-primary hover:underline text-left truncate flex-1 text-xs font-mono"
                              onClick={() => handleOpenEditContact(idx)}
                            >
                              {cont.salutation} {cont.name}
                            </button>
                            <div className="flex items-center gap-1 shrink-0 ml-1">
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                className="h-5 w-5 text-muted-foreground hover:text-primary"
                                onClick={() => handleOpenEditContact(idx)}
                              >
                                <Edit2 className="h-3 w-3" />
                              </Button>
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                className="h-5 w-5 text-muted-foreground hover:text-destructive"
                                onClick={() => handleDeleteContact(idx)}
                              >
                                <Trash2 className="h-3 w-3" />
                              </Button>
                            </div>
                          </div>

                          {cont.designation && (
                            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                              <Briefcase className="h-3 w-3 text-muted-foreground/70 shrink-0" />
                              <span className="truncate font-medium">{cont.designation}</span>
                            </div>
                          )}

                          <div className="flex items-center gap-1.5 text-xs text-foreground font-mono">
                            <Phone className="h-3 w-3 text-muted-foreground/70 shrink-0" />
                            <span>{cont.mobile || "—"}</span>
                          </div>

                          {cont.phone && (
                            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground font-mono">
                              <PhoneCall className="h-3 w-3 text-muted-foreground/70 shrink-0" />
                              <span>{cont.phone}</span>
                            </div>
                          )}

                          {cont.email && (
                            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                              <Mail className="h-3 w-3 text-muted-foreground/70 shrink-0" />
                              <span className="truncate">{cont.email}</span>
                            </div>
                          )}
                        </div>

                        {cont.location_tag && (
                          <div className="pt-2 border-t border-dashed border-border">
                            <Badge variant="outline" className="text-[10px] bg-primary/10 text-primary border-primary/30 font-medium">
                              📍 {cont.location_tag}
                            </Badge>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Footer */}
          <DialogFooter className="px-5 py-3 border-t border-border bg-card flex flex-row justify-end items-center gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-8 px-4 text-xs font-semibold rounded-xs"
              onClick={() => onOpenChange(false)}
              disabled={isSaving}
            >
              Cancel
            </Button>
            <Button
              type="button"
              className="bg-primary text-primary-foreground hover:bg-primary/90 h-8 px-5 text-xs font-semibold rounded-xs shadow-xs"
              onClick={handleSaveMaster}
              disabled={isSaving}
            >
              {isSaving ? "Saving..." : "Save Party Details"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* SUB-DIALOG: ADD / EDIT ADDRESS */}
      <Dialog open={addressModalOpen} onOpenChange={setAddressModalOpen}>
        <DialogContent className="max-w-md bg-background border border-border shadow-xl rounded-sm p-4">
          <DialogHeader className="pb-2 border-b border-border">
            <DialogTitle className="text-xs font-bold flex items-center gap-2 font-mono uppercase text-foreground">
              <MapPin className="h-4 w-4 text-primary" />
              <span>{editingAddrIndex !== null ? "Edit Address Details" : "Add New Address / Branch Site"}</span>
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-foreground">Address Label *</Label>
                <Input
                  className="h-8 text-xs bg-background"
                  value={addressForm.label}
                  onChange={e => setAddressForm({ ...addressForm, label: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-foreground">Address Type</Label>
                <Select
                  value={addressForm.address_type}
                  onValueChange={(val: any) => setAddressForm({ ...addressForm, address_type: val })}
                >
                  <SelectTrigger className="h-8 text-xs bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Billing">Billing Address</SelectItem>
                    <SelectItem value="Delivery">Delivery / Site Address</SelectItem>
                    <SelectItem value="Both">Both (Billing & Delivery)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-foreground">Address Line 1 *</Label>
              <Input
                className="h-8 text-xs bg-background"
                value={addressForm.address_line1}
                onChange={e => setAddressForm({ ...addressForm, address_line1: e.target.value })}
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-foreground">Address Line 2</Label>
              <Input
                className="h-8 text-xs bg-background"
                value={addressForm.address_line2 || ""}
                onChange={e => setAddressForm({ ...addressForm, address_line2: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-foreground">City *</Label>
                <Input
                  className="h-8 text-xs bg-background"
                  value={addressForm.city}
                  onChange={e => setAddressForm({ ...addressForm, city: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-foreground">Pincode</Label>
                <Input
                  className="h-8 text-xs bg-background font-mono"
                  maxLength={6}
                  value={addressForm.pincode}
                  onChange={e => setAddressForm({ ...addressForm, pincode: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-foreground">State</Label>
                <Select
                  value={addressForm.state}
                  onValueChange={(val) => setAddressForm({ ...addressForm, state: val })}
                >
                  <SelectTrigger className="h-8 text-xs bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {INDIAN_STATES.map(st => (
                      <SelectItem key={st} value={st}>{st}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-foreground">Country</Label>
                <Input
                  className="h-8 text-xs bg-background"
                  value={addressForm.country || "India"}
                  onChange={e => setAddressForm({ ...addressForm, country: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-foreground">GSTIN (Location)</Label>
                <Input
                  className="h-8 text-xs bg-background font-mono uppercase"
                  maxLength={15}
                  value={addressForm.gstin || ""}
                  onChange={e => setAddressForm({ ...addressForm, gstin: e.target.value.toUpperCase() })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-foreground">PAN No</Label>
                <Input
                  className="h-8 text-xs bg-background font-mono uppercase"
                  maxLength={10}
                  value={addressForm.pan || ""}
                  onChange={e => setAddressForm({ ...addressForm, pan: e.target.value.toUpperCase() })}
                />
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2 pt-2">
            <Button variant="outline" className="h-8 text-xs" onClick={() => setAddressModalOpen(false)}>
              Cancel
            </Button>
            <Button className="bg-primary text-primary-foreground hover:bg-primary/90 h-8 text-xs font-semibold" onClick={handleSaveAddress}>
              {editingAddrIndex !== null ? "Update Address" : "Add Address"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* SUB-DIALOG: ADD / EDIT CONTACT PERSON */}
      <Dialog open={contactModalOpen} onOpenChange={setContactModalOpen}>
        <DialogContent className="max-w-md bg-background border border-border shadow-xl rounded-sm p-4">
          <DialogHeader className="pb-2 border-b border-border">
            <DialogTitle className="text-xs font-bold flex items-center gap-2 font-mono uppercase text-foreground">
              <Phone className="h-4 w-4 text-primary" />
              <span>{editingContactIndex !== null ? "Edit Contact Person" : "Add Contact Person"}</span>
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1 col-span-1">
                <Label className="text-xs font-semibold text-foreground">Salutation</Label>
                <Select
                  value={contactForm.salutation}
                  onValueChange={(val) => setContactForm({ ...contactForm, salutation: val })}
                >
                  <SelectTrigger className="h-8 text-xs bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Mr.">Mr.</SelectItem>
                    <SelectItem value="Ms.">Ms.</SelectItem>
                    <SelectItem value="Mrs.">Mrs.</SelectItem>
                    <SelectItem value="Dr.">Dr.</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1 col-span-2">
                <Label className="text-xs font-semibold text-foreground">Contact Person Name *</Label>
                <Input
                  className="h-8 text-xs bg-background"
                  value={contactForm.name}
                  onChange={e => setContactForm({ ...contactForm, name: e.target.value })}
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-foreground">Designation / Role</Label>
              <Input
                className="h-8 text-xs bg-background"
                value={contactForm.designation || ""}
                onChange={e => setContactForm({ ...contactForm, designation: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-foreground">Mobile Number *</Label>
                <Input
                  className="h-8 text-xs bg-background font-mono"
                  value={contactForm.mobile}
                  onChange={e => setContactForm({ ...contactForm, mobile: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-foreground">Phone / Landline</Label>
                <Input
                  className="h-8 text-xs bg-background font-mono"
                  value={contactForm.phone || ""}
                  onChange={e => setContactForm({ ...contactForm, phone: e.target.value })}
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-foreground">Email ID</Label>
              <Input
                type="email"
                className="h-8 text-xs bg-background"
                value={contactForm.email || ""}
                onChange={e => setContactForm({ ...contactForm, email: e.target.value })}
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-foreground">Associated Site Tag</Label>
              <Input
                className="h-8 text-xs bg-background"
                value={contactForm.location_tag || ""}
                onChange={e => setContactForm({ ...contactForm, location_tag: e.target.value })}
              />
            </div>
          </div>

          <DialogFooter className="gap-2 pt-2">
            <Button variant="outline" className="h-8 text-xs" onClick={() => setContactModalOpen(false)}>
              Cancel
            </Button>
            <Button className="bg-primary text-primary-foreground hover:bg-primary/90 h-8 text-xs font-semibold" onClick={handleSaveContact}>
              {editingContactIndex !== null ? "Update Contact" : "Add Contact"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
