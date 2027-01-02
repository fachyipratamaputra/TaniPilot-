import React from 'react';
import { AppIcon } from './common/AppIcon';
import { IonCard, IonCardContent, IonCardHeader, IonCardTitle, IonChip } from '@ionic/react';


interface ModuleStageNoticeProps {
  title: string;
  stage: string;
  description: string;
  plannedFeatures: string[];
}

export const ModuleStageNotice: React.FC<ModuleStageNoticeProps> = ({
  title,
  stage,
  description,
  plannedFeatures,
}) => {
  return (
    <IonCard>
      <IonCardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <IonCardTitle className="text-lg font-bold text-[#102116]">{title}</IonCardTitle>
          <IonChip color="primary" outline>
            <AppIcon name="construct-outline" />
            <span>{stage}</span>
          </IonChip>
        </div>
      </IonCardHeader>
      <IonCardContent className="space-y-3 text-sm text-slate-600">
        <p>{description}</p>
        <div>
          <p className="mb-1.5 font-semibold text-slate-800">Cakupan implementasi modul:</p>
          <ul className="list-disc space-y-1 pl-5">
            {plannedFeatures.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </IonCardContent>
    </IonCard>
  );
};
