import type { CropType } from '../common/domain.enums';

export type KnowledgeTopic =
  | 'disease'
  | 'pest'
  | 'vector'
  | 'secondary_condition'
  | 'quarantine'
  | 'nutrient_deficiency'
  | 'physiological_disorder';

export interface KnowledgeBaseDocument {
  id: string;
  title: string;
  source: string;
  url: string;
  documentId: string;
  cropTypes: CropType[];
  topic: KnowledgeTopic;
  issueName: string;
  scientificName: string | null;
  accessedAt: string;
  lastUpdated: string | null;
  licenseAndAccess: string;
  summary: string;
  symptoms: string[];
  environmentalFactors: string[];
  managementRecommendations: string[];
  keywords: string[];
  limitations: string;
}

export interface KnowledgeSourceSummary {
  source: string;
  documentCount: number;
  urls: string[];
  accessStatus: string;
  licenseAndAccess: string;
  accessedAt: string;
}

export interface KnowledgeBaseDataset {
  version: string;
  updatedAt: string;
  defaultFocusCrop: CropType;
  supportedCrops: CropType[];
  disclaimer: string;
  entries: KnowledgeBaseDocument[];
}

export interface RetrieveKnowledgeInput {
  query?: string;
  cropType?: CropType | string;
  symptoms?: string[];
  issue?: string;
  environment?: string;
  topic?: KnowledgeTopic;
  limit?: number;
}

export interface RetrievedKnowledgeHit {
  id: string;
  title: string;
  source: string;
  url: string;
  documentId: string;
  cropTypes: CropType[];
  topic: KnowledgeTopic;
  issueName: string;
  scientificName: string | null;
  accessedAt: string;
  lastUpdated: string | null;
  licenseAndAccess: string;
  summary: string;
  symptoms: string[];
  environmentalFactors: string[];
  managementRecommendations: string[];
  limitations: string;
  score: number;
  matchedTerms: string[];
}

export interface RetrieveKnowledgeResult {
  found: boolean;
  queryUsed: string;
  cropTypeFilter: string | null;
  totalMatched: number;
  returnedCount: number;
  knowledgeBaseVersion: string;
  results: RetrievedKnowledgeHit[];
  limitationMessage: string | null;
}

export interface GroundedRecommendedAction {
  action: string;
  sourceId: string;
  sourceTitle: string;
  sourceName: string;
  sourceUrl: string;
}
