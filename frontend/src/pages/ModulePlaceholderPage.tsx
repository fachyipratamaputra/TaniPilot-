import React from 'react';
import { ModuleStageNotice } from '../components/ModuleStageNotice';
import { MainLayout } from '../layouts/MainLayout';

interface ModulePlaceholderPageProps {
  title: string;
  stage: string;
  description: string;
  plannedFeatures: string[];
}

export const ModulePlaceholderPage: React.FC<ModulePlaceholderPageProps> = ({
  title,
  stage,
  description,
  plannedFeatures,
}) => {
  return (
    <MainLayout title={title} previewMode>
      <div className="mx-auto max-w-4xl pb-8">
        <ModuleStageNotice
          title={title}
          stage={stage}
          description={description}
          plannedFeatures={plannedFeatures}
        />
      </div>
    </MainLayout>
  );
};
