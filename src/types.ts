/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface BookIdentifier {
  type: 'ISBN_10' | 'ISBN_13' | 'ISSN' | 'OTHER';
  identifier: string;
}

export interface BookSourceLink {
  source: 'google_books' | 'curitiba' | 'amazon';
  kind: 'info' | 'preview';
  url: string;
  isbn: string;
  reviewRequired?: boolean;
}

export interface BookInfo {
  editionReferences?: EditionReference[];
  curitibaTitleReference?: { productId: string };
  id: string;
  title: string;
  subtitle?: string;
  reference?: string;
  authors?: string[];
  publisher?: string;
  publishedDate?: string;
  description?: string;
  pageCount?: number;
  categories?: string[];
  department?: string;
  productCategory?: string;
  additionalImages?: string[];
  thumbnailUrl?: string;
  language?: string;
  isbn10?: string;
  isbn13?: string;
  rawIdentifiers?: BookIdentifier[];
  
  // Custom BrasilAPI properties
  year?: number | string;
  location?: string;
  format?: string;
  edition?: string;
  origin?: string;
  weight?: number;
  weightUnit?: 'g' | 'kg';
  width?: number;
  height?: number;
  depth?: number;
  dimensionsUnit?: 'cm';
  // Original Amazon units and item/package distinction; not part of the registration export.
  amazonPhysical?: {
    item?: Partial<Record<'height' | 'width' | 'length' | 'weight', { value: number; unit: string }>>;
    package?: Partial<Record<'height' | 'width' | 'length' | 'weight', { value: number; unit: string }>>;
  };
  // Public SP-API image roles, retained for fallback decisions; not part of the registration export.
  amazonImages?: { variant: string; link: string }[];
  // Internal edition reference from a matching official catalog result; never a replacement ISBN.
  amazonCatalogReference?: { asin: string; isbn: string; marketplaceId: string };
  amazonTitleReference?: { asin: string; marketplaceId: string; coverUrl?: string };
  // Informative navigation references for one selected ASIN, never commercial categories.
  amazonCategoryReference?: { asin: string; isbn: string; marketplaceId: string; classifications: import('../shared/amazonCategories').AmazonBrowseNode[] };
  // Returned SP-API candidates retained for optional review, never registration fields.
  amazonCandidates?: AmazonCatalogCandidate[];
  amazonReviewRequired?: boolean;
  // Field names/reasons only; source values remain available in the laboratory for review.
  bibliographicWarnings?: string[];
  enrichmentSource?: string;
  provenance?: Record<string, string>;
  provider?: string;
  coverUrl?: string;
  synopsis?: string;
  sourceLinks?: BookSourceLink[];
  googleBooksReference?: { volumeId: string; isbn: string; infoLink?: string; previewLink?: string;
    coverUrl?: string; descriptionAvailable: boolean; contentReviewRequired: true; categories?: string[]; mainCategory?: string };
}

export interface AmazonCatalogCandidate {
  asin: string; isbn: string; marketplaceId: string;
  isbn10?: string; isbn13?: string; identifiers?: { type: string; identifier: string }[];
  title?: string; authors?: string[]; publisher?: string; edition?: string;
  publicationDate?: string; language?: string; binding?: string; pageCount?: number;
  physical?: BookInfo['amazonPhysical'];
  images?: { variant: string; link: string; width?: number; height?: number }[];
}

export type BookCondition = 'novo' | 'usado';

export type RegistrationMode =
  | 'new_product'
  | 'reuse_existing_new'
  | 'new_used_from_known_edition';

export interface RegistrationDraft {
  // Candidate only: never selected as commercial content without an operator action.
  googleBooksReference?: BookInfo['googleBooksReference'];
  editionReferences?: EditionReference[];
  // Transient editor values, excluded from registration snapshots.
  conditionChildCodes?: Partial<Record<BookCondition, string>>;
  // Internal source references, not commercial content or registration export fields.
  sourceLinks?: BookSourceLink[];
  // Identificação e códigos
  condition: BookCondition;
  registrationMode?: RegistrationMode;
  parentCode: string; // Código Pai (ex.: LV26579-P), obrigatório no cadastro
  childCode: string; // Código Filho (automático com ISBN-13 se novo, manual se usado)
  ean: string; // EAN = ISBN-13
  isbn13: string;
  isbn10: string;

  // Categorização e Marcas
  category: string;
  magazordCategoryId?: number;
  magazordCategoryStoreId?: string;
  categorySource?: 'magazord';
  brand: string; // Marca (ex.: Pão Diário)
  publisher: string; // Editora (ex.: Publicações Pão Diário)

  // Dados Bibliográficos
  title: string;
  subtitle?: string;
  authors: string[];
  year?: string;
  edition?: string;
  language?: string;
  pageCount?: number;
  format?: string;

  // Medidas e Peso
  weight?: number; // em gramas
  weightUnit: 'g' | 'kg';
  width?: number; // em cm
  height?: number; // em cm
  depth?: number; // em cm (espessura)

  // Conteúdo
  shortDescription?: string;
  shortDescriptionEdited?: boolean;
  metaDescription?: string;
  metaDescriptionEdited?: boolean;
  usedConditionTemplateId?: string;
  synopsis: string;
  usedBookConditionNotes?: string; // Observações físicas do exemplar quando Usado
  description?: string; // Descrição final composta (para envio à Magazord)

  // Comercial e Estoque
  price: string; // Preço de venda em R$ (começa vazio)
  quantity: number; // Estoque inicial (default 1)
  location: string; // Localização fixa: "Sebo Livraria Sul"

  // Imagens
  mainImageUrl?: string;
  additionalImageUrls: string[];
  imageSelectionManual?: boolean; // Editing state only; never exported in a registration snapshot.

  // Configurações Fiscais e Avançadas
  ncm: string;
  fiscalOrigin: string;
  fiscalBenefitCode?: string; // Provisional store suggestion; not a universal tax rule or API parameter.
  unit: string;
}

export type MagazordMatchStatus =
  | 'NOT_FOUND'
  | 'NEW_PRODUCT_FOUND'
  | 'USED_EDITION_FOUND'
  | 'NEW_AND_USED_FOUND'
  | 'MULTIPLE_MATCHES'
  | 'ERROR';

export interface MagazordMatchItem {
  id: string;
  parentCode: string;
  childCode: string;
  condition: BookCondition;
  title: string;
  sku?: string;
  stock?: number;
  price?: string;
}

export interface MagazordProductCheck {
  exists: boolean;
  status: MagazordMatchStatus;
  catalogMatch: boolean; // Se a edição ou ISBN consta no catálogo Magazord
  canReuseCommercialRegistration: boolean; // Se pode reaproveitar o cadastro comercial existente (apenas para Novo)
  parentCode?: string;
  childCode?: string;
  title?: string;
  statusMessage?: string;
  sku?: string;
  existingCondition?: BookCondition;
  currentStock?: number;
  matches?: MagazordMatchItem[];
}

export interface MagazordRegistrationResult {
  success: boolean;
  parentCode: string;
  childCode: string;
  message: string;
  registeredAt: number;
}

export type UserRole = 'admin' | 'operator' | 'developer';

export interface User {
  id: string;
  name: string;
  role: UserRole;
  active: boolean;
  avatarColor?: string;
  displayName?: string;
  storeId?: string;
  storeName?: string;
  storeSlug?: string;
  environment?: OperationEnvironment;
}

export type OperationEnvironment = 'production' | 'development';

export type OperationType =
  | 'pesquisa_isbn'
  | 'novo_cadastro'
  | 'reaproveitamento_produto_novo'
  | 'novo_exemplar_usado'
  | 'novo_usado_com_edicao_conhecida'
  | 'erro_consulta'
  | 'erro_cadastro'
  | 'cadastro_simulado'
  | 'consulta_apenas';

export interface SearchHistoryItem {
  editionReferences?: EditionReference[];
  provider?: string;
  storeId?: string;
  timestamp: number;
  // Entradas legadas sem classificação são tratadas como operacionais.
  historyKind?: 'operational' | 'test';
  isbn: string;
  title: string;
  authors?: string[];
  success: boolean;
  thumbnailUrl?: string;
  magazordStatus?: 'localizado' | 'cadastrado_simulado' | 'nao_cadastrado';
  parentCode?: string;
  childCode?: string;
  condition?: BookCondition;
  operationType?: OperationType | string;
  // Auditoria de usuário e ambiente
  userId?: string;
  userName?: string;
  userRole?: UserRole;
  operationEnvironment?: OperationEnvironment;
}

export interface EditionReference {
  source: 'amazon' | 'google_books' | 'curitiba';
  id: string;
  url: string;
  marketplaceId?: string;
  isbn?: string;
}

export interface PriceComparisonItem {
  storeName: string;
  price: number;
  currency: string;
  url: string;
  available: boolean;
}
